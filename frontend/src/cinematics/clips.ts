/**
 * Turns a battle event into the cinematic clips to play, from this player's side.
 *
 * Information rules: on a plain hit the attacker sees an unidentified hull section (the ship's
 * class stays secret until it sinks); misses never show near-miss effects. The defender always
 * sees their own ship.
 */
import type { EntryView, MatchView, ShipType, Cell } from '../lib/types';
import { coord, shipAt, sectionOf, hitsOn, shipCells, idx, SHIP_LENGTH } from '../lib/grid';

export type View = 'attacker' | 'defender';

export type Clip =
  | { kind: 'miss'; view: View; cell: string; ship?: ShipType; shipDamage?: number[] }
  | { kind: 'hit'; view: 'attacker'; cell: string }
  | { kind: 'hit'; view: 'defender'; cell: string; ship: ShipType; section: number; damage: number[] }
  | { kind: 'sink'; view: View; cell: string; ship: ShipType; section: number; damage: number[] }
  | { kind: 'salvo'; view: View; results: ('miss' | 'hit' | 'sunk')[]; bombard?: boolean; ships?: (ShipType | null)[] }
  | { kind: 'recon'; view: View; area: string; count?: number }
  | { kind: 'sonar'; view: View; line: string; found?: boolean }
  | { kind: 'win'; ships: ShipType[]; damage: Record<string, number[]> }
  | { kind: 'lose'; ship: ShipType };

const lineLabel = (axis: 'row' | 'col', index: number) => (axis === 'row' ? `row ${'ABCDEFGHIJ'[index]}` : `column ${index + 1}`);

export function clipsFor(entry: EntryView | null, before: MatchView | null, after: MatchView): Clip[] {
  const clips: Clip[] = [];
  if (entry) {
    const view: View = entry.by === 'you' ? 'attacker' : 'defender';
    const myFleet = after.me.fleet;
    const marksBefore = before?.me.shotsReceived ?? after.me.shotsReceived;
    const shots = entry.shots ?? [];

    // A ship of mine to show in the foreground when the enemy misses.
    const pickOwnShip = (): { ship?: ShipType; shipDamage?: number[] } => {
      const afloat = myFleet.filter((p) => shipCells(p).some((c) => after.me.shotsReceived[idx(c.x, c.y)] !== 'hit'));
      const p = afloat[Math.floor(Math.random() * afloat.length)];
      return p ? { ship: p.type, shipDamage: hitsOn(p, after.me.shotsReceived) } : {};
    };

    const sinkClip = (s: { x: number; y: number; ship?: ShipType; cells?: Cell[] }): Clip => {
      const type = s.ship!;
      const cells = s.cells ?? [];
      // Section numbering follows the ship from its top/left end.
      const sorted = [...cells].sort((a, b) => a.x - b.x || a.y - b.y);
      const section = Math.max(0, sorted.findIndex((c) => c.x === s.x && c.y === s.y));
      return { kind: 'sink', view, cell: coord(s), ship: type, section, damage: Array.from({ length: SHIP_LENGTH[type] }, (_, i) => i) };
    };

    if (entry.kind === 'recon' && entry.recon) {
      const r = entry.recon;
      clips.push({ kind: 'recon', view, area: `${coord({ x: r.x, y: r.y })}`, count: view === 'attacker' ? r.count : undefined });
    } else if (entry.kind === 'sonar' && entry.sonar) {
      clips.push({ kind: 'sonar', view, line: lineLabel(entry.sonar.axis, entry.sonar.index), found: view === 'attacker' ? entry.sonar.found : undefined });
    } else if (shots.length > 1 || entry.kind === 'bombard') {
      clips.push({
        kind: 'salvo', view, bombard: entry.kind === 'bombard', results: shots.map((s) => s.result),
        ships: view === 'defender' ? shots.map((s) => (s.result === 'miss' ? null : shipAt(myFleet, s.x, s.y)?.type ?? null)) : undefined,
      });
      for (const s of shots) if (s.result === 'sunk') clips.push(sinkClip(s));
    } else if (shots.length === 1) {
      const s = shots[0];
      if (s.result === 'miss') {
        clips.push({ kind: 'miss', view, cell: coord(s), ...(view === 'defender' ? pickOwnShip() : {}) });
      } else if (s.result === 'sunk') {
        clips.push(sinkClip(s));
      } else if (view === 'attacker') {
        clips.push({ kind: 'hit', view, cell: coord(s) });
      } else {
        const p = shipAt(myFleet, s.x, s.y);
        if (p) clips.push({ kind: 'hit', view, cell: coord(s), ship: p.type, section: sectionOf(p, s.x, s.y), damage: hitsOn(p, marksBefore) });
      }
    }
  }

  // The battle just ended.
  if (after.phase === 'finished' && before?.phase !== 'finished' && after.winner !== null) {
    if (after.winner === 'you') {
      const afloat = after.me.fleet.filter((p) => shipCells(p).some((c) => after.me.shotsReceived[idx(c.x, c.y)] !== 'hit'));
      const damage: Record<string, number[]> = {};
      for (const p of afloat) damage[p.type] = hitsOn(p, after.me.shotsReceived);
      clips.push({ kind: 'win', ships: afloat.map((p) => p.type), damage });
    } else {
      const lastSunk = [...(entry?.shots ?? [])].reverse().find((s) => s.result === 'sunk')?.ship;
      const fallback = after.me.fleet[0]?.type ?? 'destroyer';
      // If the last ship's sinking was just shown, don't show it twice: the lose card follows directly.
      clips.push({ kind: 'lose', ship: lastSunk ?? fallback });
    }
  }
  return clips;
}

/** Caption shown over a clip. */
export function captionFor(c: Clip): { title: string; sub?: string; tone: 'red' | 'white' | 'brass' | 'green' } {
  const NAME: Record<ShipType, string> = { carrier: 'Carrier', battleship: 'Battleship', cruiser: 'Cruiser', submarine: 'Submarine', destroyer: 'Destroyer' };
  switch (c.kind) {
    case 'miss':
      return c.view === 'attacker' ? { title: 'Splash', sub: `Grid ${c.cell} · no contact`, tone: 'white' } : { title: 'Near miss', sub: `Enemy shell lands at ${c.cell}`, tone: 'white' };
    case 'hit':
      return c.view === 'attacker'
        ? { title: 'Direct hit', sub: `Grid ${c.cell} · target burning`, tone: 'red' }
        : { title: "We're hit!", sub: `${NAME[c.ship]} struck at ${c.cell}`, tone: 'red' };
    case 'sink':
      return c.view === 'attacker'
        ? { title: `Enemy ${NAME[c.ship]} sunk`, sub: `Grid ${c.cell}`, tone: 'brass' }
        : { title: `${NAME[c.ship]} lost`, sub: 'Abandon ship!', tone: 'red' };
    case 'salvo': {
      const hits = c.results.filter((r) => r !== 'miss').length;
      const what = c.bombard ? 'Bombardment' : 'Salvo';
      return c.view === 'attacker'
        ? { title: `${what}: ${hits} hit${hits === 1 ? '' : 's'}`, sub: `${c.results.length} rounds away`, tone: hits ? 'red' : 'white' }
        : { title: `Enemy ${what.toLowerCase()}`, sub: hits ? `${hits} hit${hits === 1 ? '' : 's'} on our fleet` : 'All rounds fell short', tone: hits ? 'red' : 'white' };
    }
    case 'recon':
      return c.view === 'attacker'
        ? { title: 'Recon report', sub: `${c.count} ship square${c.count === 1 ? '' : 's'} sighted around ${c.area}`, tone: 'green' }
        : { title: 'Enemy aircraft overhead', sub: `Recon plane spotted near ${c.area}`, tone: 'white' };
    case 'sonar':
      return c.view === 'attacker'
        ? { title: c.found ? 'Sonar contact' : 'Sonar: all clear', sub: `${c.line[0].toUpperCase()}${c.line.slice(1)}`, tone: 'green' }
        : { title: 'Enemy sonar ping', sub: `They are listening on ${c.line}`, tone: 'white' };
    case 'win':
      return { title: 'Victory', sub: 'The enemy fleet is destroyed', tone: 'brass' };
    case 'lose':
      return { title: 'Defeat', sub: 'Our fleet is lost', tone: 'red' };
  }
}
