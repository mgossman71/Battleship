/**
 * Match lifecycle: creation, persistence (every change is written to SQLite so battles survive
 * a restart), shot clocks, computer turns, rematches, and the stats / Elo / achievements written
 * when a battle ends.
 *
 * Sockets are reached through an injected emitter so this module stays testable. Every payload
 * is built per player with viewFor()/entryFor(): the opponent's fleet never leaves the server.
 */
import { getDb } from '../db/client.js';
import { config } from '../config.js';
import {
  createMatch, placeFleet, fire, usePower, timeoutTurn, resign, viewFor, entryFor, sideOf, shotsRequired,
  type MatchState, type Side, type AiLevel, type ActionResult, type NewPlayer,
} from '../game/match.js';
import { aiFleet, chooseShots, choosePower, knowledgeFor } from '../game/ai.js';
import { eloUpdate, kFactor } from '../game/elo.js';
import { matchAchievements, ACHIEVEMENTS } from '../game/achievements.js';
import { shipsAfloat, FLEET, type Mode, type PowerKind, type Cell } from '../game/rules.js';

export interface GameEmitter {
  toUser(userId: number, event: string, payload: unknown): void;
}
let emitter: GameEmitter = { toUser: () => {} };
export function setEmitter(e: GameEmitter) { emitter = e; }

const AI_NAMES: Record<AiLevel, string> = { ensign: 'Ensign Hale (computer)', lieutenant: 'Lt. Marlowe (computer)', admiral: 'Admiral Kessler (computer)' };

const live = new Map<number, MatchState>();
const clocks = new Map<number, NodeJS.Timeout>();
const aiTimers = new Map<number, NodeJS.Timeout>();
const rematchOffers = new Map<number, Set<Side>>();

const statusOf = (m: MatchState) => m.phase;

function persist(m: MatchState) {
  getDb()
    .prepare("UPDATE games SET status = ?, winner = ?, end_reason = ?, state_json = ?, updated_at = datetime('now'), ended_at = CASE WHEN ? = 'finished' THEN COALESCE(ended_at, datetime('now')) ELSE NULL END WHERE id = ?")
    .run(statusOf(m), m.winner, m.endReason, JSON.stringify(m), m.phase, m.id);
}

export function createGame(opts: { mode: Mode; shotClock: number; rated: boolean; p0: NewPlayer; p1: NewPlayer; firstTurn?: Side }): MatchState {
  const db = getDb();
  const ai = opts.p0.ai ?? opts.p1.ai ?? null;
  const info = db
    .prepare('INSERT INTO games (mode, shot_clock, rated, vs_computer, ai_level, status, p0_id, p1_id, p0_name, p1_name, state_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(opts.mode, opts.shotClock, opts.rated ? 1 : 0, ai ? 1 : 0, ai, 'placement', opts.p0.userId, opts.p1.userId, opts.p0.name, opts.p1.name, '{}');
  const id = Number(info.lastInsertRowid);
  const m = createMatch({ id, mode: opts.mode, shotClock: opts.shotClock, rated: opts.rated, p0: opts.p0, p1: opts.p1, firstTurn: opts.firstTurn });
  // Computer fleets deploy at once.
  for (const side of [0, 1] as Side[]) {
    const lvl = m.players[side].ai;
    if (lvl) placeFleet(m, side, aiFleet(lvl));
  }
  live.set(id, m);
  persist(m);
  return m;
}

export function computerPlayer(level: AiLevel): NewPlayer {
  return { userId: null, name: AI_NAMES[level], ai: level };
}

export function getMatch(id: number): MatchState | null {
  const cached = live.get(id);
  if (cached) return cached;
  const row = getDb().prepare('SELECT state_json FROM games WHERE id = ?').get(id) as { state_json: string } | undefined;
  if (!row || row.state_json === '{}') return null;
  const m = JSON.parse(row.state_json) as MatchState;
  if (m.phase !== 'finished') live.set(id, m);
  return m;
}

/** On boot: re-arm shot clocks and computer turns for battles that were in progress. */
export function resumeAll() {
  const rows = getDb().prepare("SELECT id FROM games WHERE status IN ('placement', 'battle')").all() as { id: number }[];
  for (const r of rows) {
    const m = getMatch(r.id);
    if (m) schedule(m);
  }
  return rows.length;
}

function humanSides(m: MatchState): Side[] {
  return ([0, 1] as Side[]).filter((s) => m.players[s].userId !== null);
}

export function pushState(m: MatchState, onlySide?: Side) {
  for (const s of humanSides(m)) {
    if (onlySide !== undefined && s !== onlySide) continue;
    emitter.toUser(m.players[s].userId!, 'game:state', viewFor(m, s));
  }
}

/** After any action: persist, tell each player what happened (from their side), re-arm timers. */
function afterAction(m: MatchState, res: ActionResult) {
  if (!res.ok) return;
  persist(m);
  for (const s of humanSides(m)) {
    const payload = { gameId: m.id, entry: res.entry ? entryFor(res.entry, s) : null, state: viewFor(m, s) };
    emitter.toUser(m.players[s].userId!, res.entry ? 'game:event' : 'game:state', res.entry ? payload : payload.state);
  }
  if (m.phase === 'finished') {
    const awarded = finalize(m);
    for (const s of humanSides(m)) {
      const list = awarded[s];
      if (list?.length) emitter.toUser(m.players[s].userId!, 'achievements', { gameId: m.id, achievements: ACHIEVEMENTS.filter((a) => list.includes(a.slug)) });
    }
    live.delete(m.id);
  }
  schedule(m);
}

function clearTimers(id: number) {
  const c = clocks.get(id);
  if (c) clearTimeout(c);
  clocks.delete(id);
  const a = aiTimers.get(id);
  if (a) clearTimeout(a);
  aiTimers.delete(id);
}

function schedule(m: MatchState) {
  clearTimers(m.id);
  if (m.phase !== 'battle') return;
  const turnNo = m.turnNo;
  if (m.turnDeadline) {
    const ms = Math.max(0, m.turnDeadline - Date.now());
    clocks.set(m.id, setTimeout(() => {
      const cur = getMatch(m.id);
      if (!cur || cur.phase !== 'battle' || cur.turnNo !== turnNo) return;
      afterAction(cur, timeoutTurn(cur));
    }, ms));
  }
  const lvl = m.players[m.turn].ai;
  if (lvl) {
    // Pause long enough for the human's cinematic to play before the computer answers.
    const delay = config.aiDelayMs * (1 + Math.random() * 0.85);
    aiTimers.set(m.id, setTimeout(() => {
      const cur = getMatch(m.id);
      if (!cur || cur.phase !== 'battle' || cur.turnNo !== turnNo) return;
      const side = cur.turn;
      const k = knowledgeFor(cur, side);
      const power = cur.mode === 'powerups' ? choosePower(lvl, k, cur.players[side].powerups) : null;
      const r = power ? usePower(cur, side, power.kind, power) : fire(cur, side, chooseShots(lvl, k, shotsRequired(cur, side)));
      afterAction(cur, r.ok ? r : fire(cur, side, chooseShots('ensign', k, shotsRequired(cur, side))));
    }, delay));
  }
}

// ---------- Player actions (called from the socket layer) ----------

type Ack = { ok: true } | { ok: false; error: string };

function forUser(gameId: number, userId: number): { m: MatchState; side: Side } | { error: string } {
  const m = getMatch(gameId);
  if (!m) return { error: 'Battle not found.' };
  const side = sideOf(m, userId);
  if (side === null) return { error: 'You are not part of that battle.' };
  return { m, side };
}

export function actPlace(gameId: number, userId: number, fleet: unknown): Ack {
  const f = forUser(gameId, userId);
  if ('error' in f) return { ok: false, error: f.error };
  const r = placeFleet(f.m, f.side, fleet);
  if (!r.ok) return r;
  afterAction(f.m, r);
  return { ok: true };
}

export function actFire(gameId: number, userId: number, cells: Cell[]): Ack {
  const f = forUser(gameId, userId);
  if ('error' in f) return { ok: false, error: f.error };
  const r = fire(f.m, f.side, cells);
  if (!r.ok) return r;
  afterAction(f.m, r);
  return { ok: true };
}

export function actPower(gameId: number, userId: number, kind: PowerKind, args: { x?: number; y?: number; axis?: 'row' | 'col'; index?: number }): Ack {
  const f = forUser(gameId, userId);
  if ('error' in f) return { ok: false, error: f.error };
  if (!['recon', 'sonar', 'bombard'].includes(kind)) return { ok: false, error: 'Unknown ability.' };
  const r = usePower(f.m, f.side, kind, args);
  if (!r.ok) return r;
  afterAction(f.m, r);
  return { ok: true };
}

export function actResign(gameId: number, userId: number): Ack {
  const f = forUser(gameId, userId);
  if ('error' in f) return { ok: false, error: f.error };
  const r = resign(f.m, f.side);
  if (!r.ok) return r;
  afterAction(f.m, r);
  return { ok: true };
}

export function viewForUser(gameId: number, userId: number) {
  const f = forUser(gameId, userId);
  if ('error' in f) return null;
  return viewFor(f.m, f.side);
}

export function opponentOf(gameId: number, userId: number): number | null {
  const f = forUser(gameId, userId);
  if ('error' in f) return null;
  return f.m.players[f.side === 0 ? 1 : 0].userId;
}

/**
 * Rematch: against the computer it starts at once; against a person both must ask.
 * Returns the new game when it starts.
 */
export function actRematch(gameId: number, userId: number): { ok: true; started?: MatchState; waiting?: boolean } | { ok: false; error: string } {
  const f = forUser(gameId, userId);
  if ('error' in f) return { ok: false, error: f.error };
  const { m, side } = f;
  if (m.phase !== 'finished') return { ok: false, error: 'Finish this battle first.' };
  const start = () => {
    rematchOffers.delete(gameId);
    // Swap who moves first.
    const firstTurn: Side = m.firstTurn === 0 ? 1 : 0;
    const strip = (s: Side): NewPlayer => ({ userId: m.players[s].userId, name: m.players[s].name, guest: m.players[s].guest, ai: m.players[s].ai });
    const n = createGame({ mode: m.mode, shotClock: m.shotClock, rated: m.rated, p0: strip(0), p1: strip(1), firstTurn });
    for (const s of humanSides(n)) emitter.toUser(n.players[s].userId!, 'game:start', { gameId: n.id, rematch: true });
    return n;
  };
  if (m.vsComputer) return { ok: true, started: start() };
  const offers = rematchOffers.get(gameId) ?? new Set<Side>();
  offers.add(side);
  rematchOffers.set(gameId, offers);
  if (offers.size === 2) return { ok: true, started: start() };
  const other = m.players[side === 0 ? 1 : 0].userId;
  if (other) emitter.toUser(other, 'game:rematch:offered', { gameId, by: m.players[side].name });
  return { ok: true, waiting: true };
}

/** Battles a user can return to. */
export function activeGamesFor(userId: number) {
  return getDb()
    .prepare("SELECT id, mode, status, p0_id, p1_id, p0_name, p1_name, vs_computer, created_at FROM games WHERE status IN ('placement', 'battle') AND (p0_id = ? OR p1_id = ?) ORDER BY id DESC LIMIT 20")
    .all(userId, userId) as any[];
}

// ---------- End of battle: stats, ratings, achievements ----------

function finalize(m: MatchState): Partial<Record<Side, string[]>> {
  const db = getDb();
  const awarded: Partial<Record<Side, string[]>> = {};
  const tx = db.transaction(() => {
    const already = db.prepare('SELECT 1 FROM game_players WHERE game_id = ?').get(m.id);
    if (already) return;
    const pool = m.mode === 'classic' ? 'classic' : 'tactical';
    const col = pool === 'classic' ? 'rating_classic' : 'rating_tactical';
    const users = ([0, 1] as Side[]).map((s) => {
      const id = m.players[s].userId;
      return id ? (db.prepare('SELECT id, is_guest, games_played, ' + col + ' AS rating FROM users WHERE id = ?').get(id) as { id: number; is_guest: number; games_played: number; rating: number } | undefined) : undefined;
    });
    const rated = m.rated && users[0] && users[1] && !users[0].is_guest && !users[1].is_guest && m.winner !== null;
    const after: (number | null)[] = [null, null];
    if (rated && m.winner !== null) {
      const w = users[m.winner]!, l = users[m.winner === 0 ? 1 : 0]!;
      const r = eloUpdate(w.rating, l.rating, kFactor(w.games_played), kFactor(l.games_played));
      after[m.winner] = r.winner;
      after[m.winner === 0 ? 1 : 0] = r.loser;
    }
    for (const s of [0, 1] as Side[]) {
      const p = m.players[s];
      const u = users[s];
      const won = m.winner === s;
      const lost = FLEET.length - (p.ready ? shipsAfloat(p.board).length : FLEET.length);
      db.prepare('INSERT INTO game_players (game_id, side, user_id, won, shots, hits, best_streak, ships_lost, rating_before, rating_after) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run(m.id, s, p.userId, won ? 1 : 0, p.shotsFired, p.hits, p.bestStreak, lost, rated && u ? u.rating : null, after[s]);
      if (!u || u.is_guest) continue;
      db.prepare(`UPDATE users SET games_played = games_played + 1, wins = wins + ?, losses = losses + ?${after[s] !== null ? `, ${col} = ?` : ''} WHERE id = ?`)
        .run(...([won ? 1 : 0, won ? 0 : 1, ...(after[s] !== null ? [after[s]] : []), u.id] as number[]));
      if (after[s] !== null) {
        db.prepare('INSERT INTO ratings_history (user_id, game_id, pool, rating_before, rating_after) VALUES (?, ?, ?, ?, ?)').run(u.id, m.id, pool, u.rating, after[s]);
      }
      const earned = matchAchievements(m, s);
      const wins = (db.prepare('SELECT wins FROM users WHERE id = ?').get(u.id) as { wins: number }).wins;
      if (wins >= 10) earned.push('fleet_admiral');
      const fresh: string[] = [];
      for (const slug of earned) {
        const r = db.prepare('INSERT OR IGNORE INTO user_achievements (user_id, slug) VALUES (?, ?)').run(u.id, slug);
        if (r.changes) fresh.push(slug);
      }
      awarded[s] = fresh;
    }
  });
  tx();
  return awarded;
}

/**
 * Battles nobody will finish: fleets never deployed within a day, or no move for a week.
 * They're closed as abandoned with no winner and no effect on stats or ratings.
 */
export function abandonStale(): number {
  const rows = getDb()
    .prepare("SELECT id FROM games WHERE (status = 'placement' AND updated_at < datetime('now', '-1 day')) OR (status = 'battle' AND updated_at < datetime('now', '-7 days'))")
    .all() as { id: number }[];
  for (const r of rows) {
    const m = getMatch(r.id);
    if (!m || m.phase === 'finished') continue;
    clearTimers(m.id);
    m.phase = 'finished';
    m.winner = null;
    m.endReason = 'abandoned';
    m.turnDeadline = null;
    m.endedAt = Date.now();
    persist(m);
    live.delete(m.id);
    pushState(m);
  }
  return rows.length;
}

/** For tests and shutdown. */
export function stopAllTimers() {
  for (const id of [...clocks.keys(), ...aiTimers.keys()]) clearTimers(id);
}
