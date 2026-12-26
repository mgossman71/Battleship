/**
 * The match state machine: placement → battle → finished. Pure logic (no sockets, no DB) so
 * it can be unit-tested and serialised to JSON as-is.
 *
 * Hidden information: a player's fleet lives only in `players[i].board.fleet`. Clients only
 * ever receive `viewFor()` / `entryFor()` output, which never includes the opponent's fleet
 * before the match is over.
 */
import {
  FLEET, GRID, idx, newBoard, fireAt, shipsAfloat, allSunk, openCells, randInt, validateFleet,
  reconCount, sonarPing, plusCells, inBounds, shipCells, isSunk,
  type Board, type Cell, type Mode, type Placement, type PowerKind, type Rng, type ShotMark, type ShotOutcome, type ShipType,
} from './rules.js';

export type AiLevel = 'ensign' | 'lieutenant' | 'admiral';
export const AI_LEVELS: AiLevel[] = ['ensign', 'lieutenant', 'admiral'];
export type Phase = 'placement' | 'battle' | 'finished';
export type EndReason = 'fleet_destroyed' | 'resign' | 'timeout' | 'abandoned';
export type Side = 0 | 1;

export interface Powerups { recon: number; sonar: number; bombard: number }

export interface PlayerState {
  userId: number | null; // null = computer
  name: string;
  guest: boolean;
  ai: AiLevel | null;
  ready: boolean;
  board: Board; // MY waters: my fleet + shots fired at me
  powerups: Powerups;
  bombardUsed: boolean;
  streak: number;
  bestStreak: number;
  timeouts: number;
  shotsFired: number;
  hits: number;
}

export type EntryKind = 'shot' | 'salvo' | 'bombard' | 'recon' | 'sonar' | 'timeout';

export interface LogEntry {
  seq: number;
  turnNo: number;
  by: Side;
  kind: EntryKind;
  shots?: ShotOutcome[];
  recon?: { x: number; y: number; count: number };
  sonar?: { axis: 'row' | 'col'; index: number; found: boolean };
  earned?: Partial<Powerups>;
  at: number;
}

export interface MatchState {
  id: number;
  mode: Mode;
  shotClock: number; // seconds per turn, 0 = off
  rated: boolean;
  vsComputer: boolean;
  phase: Phase;
  players: [PlayerState, PlayerState];
  firstTurn: Side;
  turn: Side;
  turnNo: number;
  turnDeadline: number | null;
  log: LogEntry[];
  winner: Side | null;
  endReason: EndReason | null;
  createdAt: number;
  endedAt: number | null;
}

/** Extra time on the shot clock so the opponent's cinematic can finish before your clock bites. */
export const CLOCK_GRACE_MS = 9000;
export const MAX_TIMEOUTS = 3;

export interface NewPlayer { userId: number | null; name: string; guest?: boolean; ai?: AiLevel | null }

export function createMatch(opts: {
  id: number; mode: Mode; shotClock: number; rated: boolean; p0: NewPlayer; p1: NewPlayer; firstTurn?: Side; now?: number;
}): MatchState {
  const mk = (p: NewPlayer): PlayerState => ({
    userId: p.userId, name: p.name, guest: !!p.guest, ai: p.ai ?? null, ready: false,
    board: newBoard([]), powerups: { recon: 0, sonar: opts.mode === 'powerups' ? 1 : 0, bombard: 0 }, bombardUsed: false,
    streak: 0, bestStreak: 0, timeouts: 0, shotsFired: 0, hits: 0,
  });
  return {
    id: opts.id, mode: opts.mode, shotClock: opts.shotClock, rated: opts.rated,
    vsComputer: !!(opts.p0.ai || opts.p1.ai),
    phase: 'placement', players: [mk(opts.p0), mk(opts.p1)],
    firstTurn: opts.firstTurn ?? 0, turn: opts.firstTurn ?? 0, turnNo: 0, turnDeadline: null,
    log: [], winner: null, endReason: null, createdAt: opts.now ?? Date.now(), endedAt: null,
  };
}

const other = (s: Side): Side => (s === 0 ? 1 : 0);

export type ActionResult = { ok: true; entry?: LogEntry; finished?: boolean } | { ok: false; error: string };

export function sideOf(m: MatchState, userId: number): Side | null {
  if (m.players[0].userId === userId) return 0;
  if (m.players[1].userId === userId) return 1;
  return null;
}

function armClock(m: MatchState, now: number) {
  m.turnDeadline = m.shotClock > 0 && m.phase === 'battle' ? now + m.shotClock * 1000 + CLOCK_GRACE_MS : null;
}

export function placeFleet(m: MatchState, side: Side, fleet: unknown, now = Date.now()): ActionResult {
  if (m.phase !== 'placement') return { ok: false, error: 'The battle has already begun.' };
  const v = validateFleet(fleet);
  if (!v.ok) return v;
  const p = m.players[side];
  p.board = newBoard(v.fleet);
  p.ready = true;
  if (m.players[0].ready && m.players[1].ready) {
    m.phase = 'battle';
    m.turn = m.firstTurn;
    m.turnNo = 1;
    armClock(m, now);
  }
  return { ok: true };
}

/** How many shots the side to move must fire this turn. */
export function shotsRequired(m: MatchState, side: Side): number {
  if (m.mode !== 'salvo') return 1;
  const mine = shipsAfloat(m.players[side].board).length;
  const open = openCells(m.players[other(side)].board).length;
  return Math.max(1, Math.min(mine, open));
}

function checkTurn(m: MatchState, side: Side): string | null {
  if (m.phase === 'placement') return 'Waiting for both fleets to deploy.';
  if (m.phase === 'finished') return 'The battle is over.';
  if (m.turn !== side) return "It's not your turn.";
  return null;
}

/** Resolve shots against the defender and do the bookkeeping shared by every attack. */
function resolveShots(m: MatchState, side: Side, cells: Cell[]): ShotOutcome[] | string {
  const target = m.players[other(side)].board;
  const seen = new Set<number>();
  for (const c of cells) {
    if (!inBounds(c.x, c.y)) return 'That grid square is off the chart.';
    const k = idx(c.x, c.y);
    if (seen.has(k)) return 'Each shot in a salvo must target a different square.';
    if (target.shots[k]) return 'You already fired on that square.';
    seen.add(k);
  }
  const me = m.players[side];
  const out: ShotOutcome[] = [];
  for (const c of cells) {
    const r = fireAt(target, c.x, c.y);
    if (!r.ok) return r.error;
    out.push(r.outcome);
    me.shotsFired++;
    if (r.outcome.result === 'miss') {
      me.streak = 0;
    } else {
      me.hits++;
      me.streak++;
      me.bestStreak = Math.max(me.bestStreak, me.streak);
    }
  }
  return out;
}

function awardPowerups(m: MatchState, side: Side, shots: ShotOutcome[], streakBefore: number): Partial<Powerups> | undefined {
  if (m.mode !== 'powerups') return undefined;
  const me = m.players[side];
  const earned: Partial<Powerups> = {};
  const sinks = shots.filter((s) => s.result === 'sunk').length;
  if (sinks > 0) {
    earned.recon = sinks;
    me.powerups.recon += sinks;
    if (!me.bombardUsed && me.powerups.bombard === 0) {
      earned.bombard = 1;
      me.powerups.bombard = 1;
    }
  }
  // Every third hit in a row earns a sonar ping.
  const sonar = Math.floor(me.streak / 3) - Math.floor(Math.min(streakBefore, me.streak) / 3);
  if (me.streak >= 3 && sonar > 0) {
    earned.sonar = sonar;
    me.powerups.sonar += sonar;
  }
  return Object.keys(earned).length ? earned : undefined;
}

function endTurn(m: MatchState, side: Side, entry: LogEntry, now: number): ActionResult {
  m.log.push(entry);
  if (allSunk(m.players[other(side)].board)) {
    finish(m, side, 'fleet_destroyed', now);
    return { ok: true, entry, finished: true };
  }
  m.turn = other(side);
  m.turnNo++;
  armClock(m, now);
  return { ok: true, entry };
}

export function finish(m: MatchState, winner: Side, reason: EndReason, now = Date.now()) {
  m.phase = 'finished';
  m.winner = winner;
  m.endReason = reason;
  m.turnDeadline = null;
  m.endedAt = now;
}

export function fire(m: MatchState, side: Side, cells: Cell[], now = Date.now(), kind: EntryKind = 'shot'): ActionResult {
  const err = checkTurn(m, side);
  if (err) return { ok: false, error: err };
  const need = shotsRequired(m, side);
  if (!Array.isArray(cells) || cells.length !== need) {
    return { ok: false, error: need === 1 ? 'Pick one target.' : `Pick ${need} targets for your salvo.` };
  }
  const clean = cells.map((c) => ({ x: Number(c?.x), y: Number(c?.y) }));
  const streakBefore = m.players[side].streak;
  const shots = resolveShots(m, side, clean);
  if (typeof shots === 'string') return { ok: false, error: shots };
  const entry: LogEntry = {
    seq: m.log.length + 1, turnNo: m.turnNo, by: side,
    kind: kind === 'timeout' ? 'timeout' : need > 1 ? 'salvo' : 'shot',
    shots, earned: awardPowerups(m, side, shots, streakBefore), at: now,
  };
  if (kind === 'shot') m.players[side].timeouts = 0;
  return endTurn(m, side, entry, now);
}

export function usePower(
  m: MatchState, side: Side, kind: PowerKind, args: { x?: number; y?: number; axis?: 'row' | 'col'; index?: number }, now = Date.now(),
): ActionResult {
  const err = checkTurn(m, side);
  if (err) return { ok: false, error: err };
  if (m.mode !== 'powerups') return { ok: false, error: 'Power-ups are only available in Power-ups mode.' };
  const me = m.players[side];
  if (!(kind in me.powerups) || me.powerups[kind] <= 0) return { ok: false, error: 'You have none of those left.' };
  const target = m.players[other(side)].board;
  me.timeouts = 0;

  if (kind === 'recon') {
    const x = Number(args.x), y = Number(args.y);
    if (!inBounds(x, y)) return { ok: false, error: 'Pick a square for the recon plane.' };
    me.powerups.recon--;
    const entry: LogEntry = { seq: m.log.length + 1, turnNo: m.turnNo, by: side, kind: 'recon', recon: { x, y, count: reconCount(target, x, y) }, at: now };
    return endTurn(m, side, entry, now);
  }
  if (kind === 'sonar') {
    const axis = args.axis === 'col' ? 'col' : 'row';
    const index = Number(args.index);
    if (!Number.isInteger(index) || index < 0 || index >= GRID) return { ok: false, error: 'Pick a row or column to ping.' };
    me.powerups.sonar--;
    const entry: LogEntry = { seq: m.log.length + 1, turnNo: m.turnNo, by: side, kind: 'sonar', sonar: { axis, index, found: sonarPing(target, axis, index) }, at: now };
    return endTurn(m, side, entry, now);
  }
  // bombard: a plus pattern; squares already fired on are skipped
  const x = Number(args.x), y = Number(args.y);
  if (!inBounds(x, y)) return { ok: false, error: 'Pick a square to bombard.' };
  const cells = plusCells(x, y).filter((c) => !target.shots[idx(c.x, c.y)]);
  if (!cells.length) return { ok: false, error: 'Every square in that pattern has already been hit.' };
  const streakBefore = me.streak;
  const shots = resolveShots(m, side, cells);
  if (typeof shots === 'string') return { ok: false, error: shots };
  me.powerups.bombard--;
  me.bombardUsed = true;
  const entry: LogEntry = { seq: m.log.length + 1, turnNo: m.turnNo, by: side, kind: 'bombard', shots, earned: awardPowerups(m, side, shots, streakBefore), at: now };
  return endTurn(m, side, entry, now);
}

/** The shot clock ran out: fire at random for the side to move; three in a row forfeits. */
export function timeoutTurn(m: MatchState, rng: Rng = Math.random, now = Date.now()): ActionResult {
  if (m.phase !== 'battle') return { ok: false, error: 'not in battle' };
  const side = m.turn;
  const me = m.players[side];
  me.timeouts++;
  if (me.timeouts >= MAX_TIMEOUTS) {
    finish(m, other(side), 'timeout', now);
    return { ok: true, finished: true };
  }
  const open = openCells(m.players[other(side)].board);
  const need = shotsRequired(m, side);
  const picks: Cell[] = [];
  while (picks.length < need && open.length) picks.push(open.splice(randInt(rng, open.length), 1)[0]);
  return fire(m, side, picks, now, 'timeout');
}

export function resign(m: MatchState, side: Side, now = Date.now()): ActionResult {
  if (m.phase === 'finished') return { ok: false, error: 'The battle is already over.' };
  finish(m, other(side), 'resign', now);
  return { ok: true, finished: true };
}

// ---------- Client views (the only shapes that leave the server) ----------

export interface SunkShip { type: ShipType; cells: Cell[] }

export interface EntryView {
  seq: number;
  turnNo: number;
  by: 'you' | 'opponent';
  kind: EntryKind;
  shots?: ShotOutcome[];
  recon?: { x: number; y: number; count: number };
  sonar?: { axis: 'row' | 'col'; index: number; found: boolean };
  earned?: Partial<Powerups>;
  at: number;
}

export interface MatchView {
  id: number;
  mode: Mode;
  shotClock: number;
  rated: boolean;
  vsComputer: boolean;
  phase: Phase;
  turn: 'you' | 'opponent' | null;
  turnNo: number;
  turnDeadline: number | null;
  shotsRequired: number;
  me: {
    name: string; ready: boolean; fleet: Placement[]; shotsReceived: ShotMark[]; powerups: Powerups;
    timeouts: number; afloat: number; shotsFired: number; hits: number; bestStreak: number;
  };
  opponent: {
    name: string; ready: boolean; guest: boolean; ai: AiLevel | null; userId: number | null;
    /** The results of MY shots on their waters. */
    shotsReceived: ShotMark[];
    sunk: SunkShip[];
    afloat: number;
    powerups: Powerups;
    shotsFired: number; hits: number;
    /** Only revealed once the battle is over. */
    fleet?: Placement[];
  };
  log: EntryView[];
  winner: 'you' | 'opponent' | null;
  endReason: EndReason | null;
}

export function sunkShips(board: Board): SunkShip[] {
  return board.fleet.filter((p) => isSunk(board, p)).map((p) => ({ type: p.type, cells: shipCells(p) }));
}

export function entryFor(e: LogEntry, side: Side): EntryView {
  return {
    seq: e.seq, turnNo: e.turnNo, by: e.by === side ? 'you' : 'opponent', kind: e.kind,
    shots: e.shots?.map((s) => ({ ...s, cells: s.cells?.map((c) => ({ ...c })) })),
    recon: e.recon ? { ...e.recon } : undefined,
    sonar: e.sonar ? { ...e.sonar } : undefined,
    earned: e.by === side ? e.earned : undefined,
    at: e.at,
  };
}

export function viewFor(m: MatchState, side: Side): MatchView {
  const me = m.players[side];
  const op = m.players[other(side)];
  const done = m.phase === 'finished';
  return {
    id: m.id, mode: m.mode, shotClock: m.shotClock, rated: m.rated, vsComputer: m.vsComputer,
    phase: m.phase,
    turn: m.phase === 'battle' ? (m.turn === side ? 'you' : 'opponent') : null,
    turnNo: m.turnNo,
    turnDeadline: m.turnDeadline,
    shotsRequired: m.phase === 'battle' ? shotsRequired(m, m.turn) : 1,
    me: {
      name: me.name, ready: me.ready, fleet: me.board.fleet.map((p) => ({ ...p })), shotsReceived: [...me.board.shots],
      powerups: { ...me.powerups }, timeouts: me.timeouts, afloat: me.ready ? shipsAfloat(me.board).length : FLEET.length,
      shotsFired: me.shotsFired, hits: me.hits, bestStreak: me.bestStreak,
    },
    opponent: {
      name: op.name, ready: op.ready, guest: op.guest, ai: op.ai, userId: op.userId,
      shotsReceived: [...op.board.shots],
      sunk: sunkShips(op.board),
      afloat: op.ready ? shipsAfloat(op.board).length : FLEET.length,
      powerups: { ...op.powerups },
      shotsFired: op.shotsFired, hits: op.hits,
      ...(done ? { fleet: op.board.fleet.map((p) => ({ ...p })) } : {}),
    },
    log: m.log.map((e) => entryFor(e, side)),
    winner: m.winner === null ? null : m.winner === side ? 'you' : 'opponent',
    endReason: m.endReason,
  };
}
