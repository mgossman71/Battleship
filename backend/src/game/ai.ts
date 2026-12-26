/**
 * Computer opponents. They see only what a human would: the marks of their own shots and the
 * ships they have sunk (the same data `viewFor` sends to a client), never the hidden fleet.
 *
 *  - ensign:     random shots
 *  - lieutenant: hunt on a checkerboard, then target the neighbours of a hit, following a line
 *  - admiral:    probability density of every way the remaining ships could still fit,
 *                strongly weighted toward unresolved hits, with checkerboard parity when hunting
 */
import { FLEET, GRID, SHIP_LENGTH, idx, inBounds, randInt, randomFleet, plusCells, type Cell, type Placement, type Rng, type ShipType, type ShotMark } from './rules.js';
import { sunkShips, type AiLevel, type SunkShip, type Powerups, type MatchState } from './match.js';

export interface Knowledge {
  shots: ShotMark[]; // marks of my shots on the enemy
  sunk: SunkShip[];
  /** Squares intel (recon / sonar) proved empty: never worth a shot. */
  empty?: Set<number>;
}

export function aiFleet(level: AiLevel, rng: Rng = Math.random): Placement[] {
  // The admiral usually spreads its ships out so a hit tells you less about the next one.
  return randomFleet(rng, { noTouch: level === 'admiral' ? rng() < 0.75 : level === 'lieutenant' ? rng() < 0.4 : false });
}

function unknownCells(k: Knowledge): Cell[] {
  const out: Cell[] = [];
  for (let y = 0; y < GRID; y++) for (let x = 0; x < GRID; x++) if (!k.shots[idx(x, y)] && !k.empty?.has(idx(x, y))) out.push({ x, y });
  if (!out.length) for (let y = 0; y < GRID; y++) for (let x = 0; x < GRID; x++) if (!k.shots[idx(x, y)]) out.push({ x, y });
  return out;
}

function sunkSet(k: Knowledge): Set<number> {
  const s = new Set<number>();
  for (const sh of k.sunk) for (const c of sh.cells) s.add(idx(c.x, c.y));
  return s;
}

/** Hits that don't belong to a sunk ship yet: those ships are still out there, wounded. */
function openHits(k: Knowledge): Cell[] {
  const sunk = sunkSet(k);
  const out: Cell[] = [];
  for (let y = 0; y < GRID; y++) for (let x = 0; x < GRID; x++) {
    const i = idx(x, y);
    if (k.shots[i] === 'hit' && !sunk.has(i)) out.push({ x, y });
  }
  return out;
}

function remainingLengths(k: Knowledge): number[] {
  const gone = new Set<ShipType>(k.sunk.map((s) => s.type));
  return FLEET.filter((s) => !gone.has(s.type)).map((s) => s.length);
}

function pickBest(scores: Map<number, number>, rng: Rng, exclude: Set<number>): number | null {
  let best = -1;
  let ties: number[] = [];
  for (const [i, v] of scores) {
    if (exclude.has(i) || v <= 0) continue;
    if (v > best) { best = v; ties = [i]; }
    else if (v === best) ties.push(i);
  }
  if (!ties.length) return null;
  return ties[randInt(rng, ties.length)];
}

/** Probability density of ship squares over the unknown cells. */
export function densityMap(k: Knowledge, pending: Set<number> = new Set()): Map<number, number> {
  const sunk = sunkSet(k);
  const hits = openHits(k);
  const hitSet = new Set(hits.map((c) => idx(c.x, c.y)));
  const lengths = remainingLengths(k);
  const targeting = hits.length > 0;
  const scores = new Map<number, number>();
  for (const len of lengths) {
    for (let y = 0; y < GRID; y++) for (let x = 0; x < GRID; x++) for (const dir of ['h', 'v'] as const) {
      const cells: number[] = [];
      let ok = true;
      let covered = 0;
      for (let i = 0; i < len; i++) {
        const cx = dir === 'h' ? x + i : x;
        const cy = dir === 'h' ? y : y + i;
        if (!inBounds(cx, cy)) { ok = false; break; }
        const c = idx(cx, cy);
        if (k.shots[c] === 'miss' || sunk.has(c) || k.empty?.has(c)) { ok = false; break; }
        if (hitSet.has(c)) covered++;
        cells.push(c);
      }
      if (!ok) continue;
      if (targeting && covered === 0) continue;
      const w = targeting ? Math.pow(30, covered) : 1;
      for (const c of cells) if (!k.shots[c] && !pending.has(c)) scores.set(c, (scores.get(c) ?? 0) + w);
    }
  }
  if (!targeting) {
    // Parity: the smallest remaining ship must cover a square of this colour.
    const minLen = Math.min(...lengths, 99);
    if (minLen > 1) for (const [c, v] of scores) {
      const x = c % GRID, y = Math.floor(c / GRID);
      if ((x + y) % minLen !== 0) scores.set(c, v * 0.35);
    }
  }
  return scores;
}

function lieutenantPick(k: Knowledge, rng: Rng, pending: Set<number>): Cell | null {
  const hits = openHits(k);
  const free = (x: number, y: number) => inBounds(x, y) && !k.shots[idx(x, y)] && !pending.has(idx(x, y)) && !k.empty?.has(idx(x, y));
  if (hits.length) {
    const hitSet = new Set(hits.map((c) => idx(c.x, c.y)));
    // Follow a line of two or more hits first.
    const line: Cell[] = [];
    for (const h of hits) {
      for (const [dx, dy] of [[1, 0], [0, 1]]) {
        if (hitSet.has(idx(h.x + dx, h.y + dy)) && inBounds(h.x + dx, h.y + dy)) {
          let a = { ...h };
          while (inBounds(a.x - dx, a.y - dy) && hitSet.has(idx(a.x - dx, a.y - dy))) a = { x: a.x - dx, y: a.y - dy };
          let b = { ...h };
          while (inBounds(b.x + dx, b.y + dy) && hitSet.has(idx(b.x + dx, b.y + dy))) b = { x: b.x + dx, y: b.y + dy };
          if (free(a.x - dx, a.y - dy)) line.push({ x: a.x - dx, y: a.y - dy });
          if (free(b.x + dx, b.y + dy)) line.push({ x: b.x + dx, y: b.y + dy });
        }
      }
    }
    if (line.length) return line[randInt(rng, line.length)];
    const near: Cell[] = [];
    for (const h of hits) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (free(h.x + dx, h.y + dy)) near.push({ x: h.x + dx, y: h.y + dy });
    if (near.length) return near[randInt(rng, near.length)];
  }
  const all = unknownCells(k).filter((c) => !pending.has(idx(c.x, c.y)));
  const parity = all.filter((c) => (c.x + c.y) % 2 === 0);
  const pool = parity.length ? parity : all;
  return pool.length ? pool[randInt(rng, pool.length)] : null;
}

/** Choose `count` distinct targets. Salvo targets are picked one after another. */
export function chooseShots(level: AiLevel, k: Knowledge, count: number, rng: Rng = Math.random): Cell[] {
  const pending = new Set<number>();
  const out: Cell[] = [];
  for (let n = 0; n < count; n++) {
    let pick: Cell | null = null;
    if (level === 'ensign') {
      const pool = unknownCells(k).filter((c) => !pending.has(idx(c.x, c.y)));
      pick = pool.length ? pool[randInt(rng, pool.length)] : null;
    } else if (level === 'lieutenant') {
      pick = lieutenantPick(k, rng, pending);
    } else {
      const best = pickBest(densityMap(k, pending), rng, pending);
      if (best !== null) pick = { x: best % GRID, y: Math.floor(best / GRID) };
      else {
        const pool = unknownCells(k).filter((c) => !pending.has(idx(c.x, c.y)));
        pick = pool.length ? pool[randInt(rng, pool.length)] : null;
      }
    }
    if (!pick) break;
    pending.add(idx(pick.x, pick.y));
    out.push(pick);
  }
  return out;
}

export type AiPower = { kind: 'bombard'; x: number; y: number } | { kind: 'recon'; x: number; y: number } | null;

/** In power-ups mode: should the computer spend an ability this turn instead of firing? */
export function choosePower(level: AiLevel, k: Knowledge, powers: Powerups, rng: Rng = Math.random): AiPower {
  if (level === 'ensign') {
    if (powers.bombard > 0 && rng() < 0.5) {
      const pool = unknownCells(k);
      const c = pool[randInt(rng, pool.length)];
      return c ? { kind: 'bombard', ...c } : null;
    }
    return null;
  }
  const dens = densityMap(k);
  const hunting = openHits(k).length === 0;
  if (powers.bombard > 0) {
    // Bombard where the plus pattern covers the most probability mass.
    let best = 0, at: Cell | null = null;
    for (let y = 0; y < GRID; y++) for (let x = 0; x < GRID; x++) {
      const s = plusCells(x, y).reduce((acc, c) => acc + (dens.get(idx(c.x, c.y)) ?? 0), 0);
      if (s > best) { best = s; at = { x, y }; }
    }
    if (at && (level === 'admiral' || rng() < 0.6)) return { kind: 'bombard', ...at };
  }
  if (level === 'admiral' && hunting && powers.recon > 0 && rng() < 0.5) {
    let best = 0, at: Cell | null = null;
    for (let y = 1; y < GRID - 1; y++) for (let x = 1; x < GRID - 1; x++) {
      let s = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) s += dens.get(idx(x + dx, y + dy)) ?? 0;
      if (s > best) { best = s; at = { x, y }; }
    }
    if (at) return { kind: 'recon', ...at };
  }
  return null;
}

export { SHIP_LENGTH };

/** What a side has learned about the enemy waters, from the match record. */
export function knowledgeFor(m: MatchState, side: 0 | 1): Knowledge {
  const enemy = m.players[side === 0 ? 1 : 0].board;
  const empty = new Set<number>();
  const add = (i: number) => { if (enemy.shots[i] !== 'hit') empty.add(i); };
  for (const e of m.log) {
    if (e.by !== side) continue;
    if (e.recon && e.recon.count === 0) {
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (inBounds(e.recon.x + dx, e.recon.y + dy)) add(idx(e.recon.x + dx, e.recon.y + dy));
    }
    if (e.sonar && !e.sonar.found) {
      for (let i = 0; i < GRID; i++) add(e.sonar.axis === 'row' ? idx(i, e.sonar.index) : idx(e.sonar.index, i));
    }
  }
  return { shots: [...enemy.shots], sunk: sunkShips(enemy), empty };
}
