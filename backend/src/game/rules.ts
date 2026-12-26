/**
 * Core naval-battle rules. Pure functions, no I/O: the board, the fleet, placement
 * validation, shot resolution and the intel abilities used by power-ups mode.
 */

export const GRID = 10;

export type ShipType = 'carrier' | 'battleship' | 'cruiser' | 'submarine' | 'destroyer';
export type Dir = 'h' | 'v';
export type Mode = 'classic' | 'salvo' | 'powerups';
export type ShotMark = null | 'miss' | 'hit';

export interface Cell { x: number; y: number }
export interface Placement { type: ShipType; x: number; y: number; dir: Dir }

export const FLEET: { type: ShipType; length: number; name: string }[] = [
  { type: 'carrier', length: 5, name: 'Carrier' },
  { type: 'battleship', length: 4, name: 'Battleship' },
  { type: 'cruiser', length: 3, name: 'Cruiser' },
  { type: 'submarine', length: 3, name: 'Submarine' },
  { type: 'destroyer', length: 2, name: 'Destroyer' },
];
export const SHIP_LENGTH: Record<ShipType, number> = Object.fromEntries(FLEET.map((s) => [s.type, s.length])) as Record<ShipType, number>;
export const SHIP_NAME: Record<ShipType, string> = Object.fromEntries(FLEET.map((s) => [s.type, s.name])) as Record<ShipType, string>;
export const MODES: Mode[] = ['classic', 'salvo', 'powerups'];
export const SHOT_CLOCKS = [0, 30, 60] as const;

export const idx = (x: number, y: number) => y * GRID + x;
export const inBounds = (x: number, y: number) => Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0 && x < GRID && y < GRID;
export const coordLabel = (x: number, y: number) => `${'ABCDEFGHIJ'[y]}-${x + 1}`;

export function shipCells(p: Placement): Cell[] {
  const len = SHIP_LENGTH[p.type];
  const out: Cell[] = [];
  for (let i = 0; i < len; i++) out.push(p.dir === 'h' ? { x: p.x + i, y: p.y } : { x: p.x, y: p.y + i });
  return out;
}

export type Result<T = {}> = ({ ok: true } & T) | { ok: false; error: string };

/** Exactly one of each ship, on the grid, not overlapping. Ships may touch. */
export function validateFleet(fleet: unknown): Result<{ fleet: Placement[] }> {
  if (!Array.isArray(fleet) || fleet.length !== FLEET.length) return { ok: false, error: `Place all ${FLEET.length} ships.` };
  const seen = new Set<ShipType>();
  const occupied = new Set<number>();
  const clean: Placement[] = [];
  for (const raw of fleet as any[]) {
    const p: Placement = { type: raw?.type, x: Number(raw?.x), y: Number(raw?.y), dir: raw?.dir };
    if (!(p.type in SHIP_LENGTH)) return { ok: false, error: 'Unknown ship type.' };
    if (p.dir !== 'h' && p.dir !== 'v') return { ok: false, error: 'Invalid orientation.' };
    if (seen.has(p.type)) return { ok: false, error: `Only one ${SHIP_NAME[p.type]} allowed.` };
    seen.add(p.type);
    for (const c of shipCells(p)) {
      if (!inBounds(c.x, c.y)) return { ok: false, error: `${SHIP_NAME[p.type]} is off the chart.` };
      const k = idx(c.x, c.y);
      if (occupied.has(k)) return { ok: false, error: 'Ships overlap.' };
      occupied.add(k);
    }
    clean.push(p);
  }
  return { ok: true, fleet: clean };
}

export type Rng = () => number;
export const randInt = (rng: Rng, n: number) => Math.floor(rng() * n);

/** Seedable PRNG (mulberry32) for tests and simulations. */
export function seededRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A random legal fleet. With noTouch, ships never share an edge or corner (harder to hunt). */
export function randomFleet(rng: Rng = Math.random, opts: { noTouch?: boolean } = {}): Placement[] {
  for (let attempt = 0; attempt < 200; attempt++) {
    const occupied = new Set<number>();
    const blocked = new Set<number>();
    const out: Placement[] = [];
    let failed = false;
    for (const s of FLEET) {
      let placed = false;
      for (let t = 0; t < 300 && !placed; t++) {
        const dir: Dir = rng() < 0.5 ? 'h' : 'v';
        const x = randInt(rng, dir === 'h' ? GRID - s.length + 1 : GRID);
        const y = randInt(rng, dir === 'v' ? GRID - s.length + 1 : GRID);
        const p: Placement = { type: s.type, x, y, dir };
        const cells = shipCells(p);
        if (cells.some((c) => occupied.has(idx(c.x, c.y)) || (opts.noTouch && blocked.has(idx(c.x, c.y))))) continue;
        for (const c of cells) {
          occupied.add(idx(c.x, c.y));
          for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (inBounds(c.x + dx, c.y + dy)) blocked.add(idx(c.x + dx, c.y + dy));
        }
        out.push(p);
        placed = true;
      }
      if (!placed) { failed = true; break; }
    }
    if (!failed) return out;
  }
  // Fallback that always fits: ships in rows.
  return FLEET.map((s, i) => ({ type: s.type, x: 0, y: i * 2, dir: 'h' as Dir }));
}

/** A player's waters: their fleet and the marks of every shot fired at them. */
export interface Board { fleet: Placement[]; shots: ShotMark[] }

export function newBoard(fleet: Placement[]): Board {
  return { fleet, shots: Array(GRID * GRID).fill(null) };
}

export function shipAt(board: Board, x: number, y: number): Placement | null {
  for (const p of board.fleet) if (shipCells(p).some((c) => c.x === x && c.y === y)) return p;
  return null;
}

export function isSunk(board: Board, p: Placement): boolean {
  return shipCells(p).every((c) => board.shots[idx(c.x, c.y)] === 'hit');
}

export function shipsAfloat(board: Board): Placement[] {
  return board.fleet.filter((p) => !isSunk(board, p));
}

export function allSunk(board: Board): boolean {
  return board.fleet.length > 0 && board.fleet.every((p) => isSunk(board, p));
}

export interface ShotOutcome {
  x: number;
  y: number;
  result: 'miss' | 'hit' | 'sunk';
  /** Only present when the shot sank a ship (classic rules: a plain hit doesn't name the ship). */
  ship?: ShipType;
  cells?: Cell[];
}

export function fireAt(board: Board, x: number, y: number): Result<{ outcome: ShotOutcome }> {
  if (!inBounds(x, y)) return { ok: false, error: 'That grid square is off the chart.' };
  const k = idx(x, y);
  if (board.shots[k]) return { ok: false, error: `Already fired on ${coordLabel(x, y)}.` };
  const ship = shipAt(board, x, y);
  if (!ship) {
    board.shots[k] = 'miss';
    return { ok: true, outcome: { x, y, result: 'miss' } };
  }
  board.shots[k] = 'hit';
  if (isSunk(board, ship)) return { ok: true, outcome: { x, y, result: 'sunk', ship: ship.type, cells: shipCells(ship) } };
  return { ok: true, outcome: { x, y, result: 'hit' } };
}

/** Squares not yet fired on. */
export function openCells(board: Board): Cell[] {
  const out: Cell[] = [];
  for (let y = 0; y < GRID; y++) for (let x = 0; x < GRID; x++) if (!board.shots[idx(x, y)]) out.push({ x, y });
  return out;
}

// ---------- Power-ups ----------

export type PowerKind = 'recon' | 'sonar' | 'bombard';

/** Recon plane: how many undamaged ship squares lie in the 3×3 area around (cx, cy). */
export function reconCount(board: Board, cx: number, cy: number): number {
  let n = 0;
  for (let dy = -1; dy <= 1; dy++)
    for (let dx = -1; dx <= 1; dx++) {
      const x = cx + dx, y = cy + dy;
      if (inBounds(x, y) && shipAt(board, x, y) && board.shots[idx(x, y)] !== 'hit') n++;
    }
  return n;
}

/** Sonar ping: does a row or column hold any undamaged ship square? */
export function sonarPing(board: Board, axis: 'row' | 'col', index: number): boolean {
  for (let i = 0; i < GRID; i++) {
    const x = axis === 'row' ? i : index;
    const y = axis === 'row' ? index : i;
    if (shipAt(board, x, y) && board.shots[idx(x, y)] !== 'hit') return true;
  }
  return false;
}

/** Bombardment: a plus-shaped pattern centred on (cx, cy). */
export function plusCells(cx: number, cy: number): Cell[] {
  return [
    { x: cx, y: cy }, { x: cx + 1, y: cy }, { x: cx - 1, y: cy }, { x: cx, y: cy + 1 }, { x: cx, y: cy - 1 },
  ].filter((c) => inBounds(c.x, c.y));
}
