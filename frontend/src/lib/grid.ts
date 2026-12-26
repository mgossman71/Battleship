import type { Cell, Placement, ShipType, ShotMark } from './types';

export const GRID = 10;
export const ROWS = 'ABCDEFGHIJ';
export const FLEET: { type: ShipType; length: number; name: string; blurb: string }[] = [
  { type: 'carrier', length: 5, name: 'Carrier', blurb: 'Fleet carrier with a full air group' },
  { type: 'battleship', length: 4, name: 'Battleship', blurb: 'Three triple turrets of 16-inch guns' },
  { type: 'cruiser', length: 3, name: 'Cruiser', blurb: 'Fast heavy cruiser' },
  { type: 'submarine', length: 3, name: 'Submarine', blurb: 'Fleet submarine, low profile' },
  { type: 'destroyer', length: 2, name: 'Destroyer', blurb: 'Tin can: quick and nimble' },
];
export const SHIP_LENGTH = Object.fromEntries(FLEET.map((s) => [s.type, s.length])) as Record<ShipType, number>;
export const SHIP_NAME = Object.fromEntries(FLEET.map((s) => [s.type, s.name])) as Record<ShipType, string>;

export const idx = (x: number, y: number) => y * GRID + x;
export const inBounds = (x: number, y: number) => x >= 0 && y >= 0 && x < GRID && y < GRID;
export const coord = (c: Cell) => `${ROWS[c.y]}-${c.x + 1}`;

export function shipCells(p: Placement): Cell[] {
  const out: Cell[] = [];
  for (let i = 0; i < SHIP_LENGTH[p.type]; i++) out.push(p.dir === 'h' ? { x: p.x + i, y: p.y } : { x: p.x, y: p.y + i });
  return out;
}

export function fits(p: Placement, others: Placement[]): boolean {
  const taken = new Set(others.filter((o) => o.type !== p.type).flatMap(shipCells).map((c) => idx(c.x, c.y)));
  return shipCells(p).every((c) => inBounds(c.x, c.y) && !taken.has(idx(c.x, c.y)));
}

export function shipAt(fleet: Placement[], x: number, y: number): Placement | null {
  return fleet.find((p) => shipCells(p).some((c) => c.x === x && c.y === y)) ?? null;
}

/** Index of a cell within its ship (0 = bow, which is the top/left end). */
export function sectionOf(p: Placement, x: number, y: number): number {
  return p.dir === 'h' ? x - p.x : y - p.y;
}

export function hitsOn(p: Placement, marks: ShotMark[]): number[] {
  return shipCells(p).map((c, i) => (marks[idx(c.x, c.y)] === 'hit' ? i : -1)).filter((i) => i >= 0);
}

export function randomFleet(): Placement[] {
  for (let attempt = 0; attempt < 200; attempt++) {
    const out: Placement[] = [];
    let ok = true;
    for (const s of FLEET) {
      let placed = false;
      for (let t = 0; t < 200 && !placed; t++) {
        const dir = Math.random() < 0.5 ? 'h' : 'v';
        const p: Placement = { type: s.type, dir, x: Math.floor(Math.random() * (dir === 'h' ? GRID - s.length + 1 : GRID)), y: Math.floor(Math.random() * (dir === 'v' ? GRID - s.length + 1 : GRID)) };
        if (fits(p, out)) { out.push(p); placed = true; }
      }
      if (!placed) { ok = false; break; }
    }
    if (ok) return out;
  }
  return FLEET.map((s, i) => ({ type: s.type, x: 0, y: i * 2, dir: 'h' }));
}

export const MODE_LABEL: Record<string, string> = { classic: 'Classic', salvo: 'Salvo', powerups: 'Power-ups' };
export const MODE_BLURB: Record<string, string> = {
  classic: 'One shot per turn. The original duel.',
  salvo: 'Fire one shot for every ship you still have afloat.',
  powerups: 'Earn recon planes, sonar pings and a bombardment.',
};
export const AI_LABEL: Record<string, string> = { ensign: 'Ensign', lieutenant: 'Lieutenant', admiral: 'Admiral' };
export const AI_BLURB: Record<string, string> = {
  ensign: 'Fires at random. Good for learning.',
  lieutenant: 'Hunts methodically and finishes wounded ships.',
  admiral: 'Plots the odds of every square. Ruthless.',
};
