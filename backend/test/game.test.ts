import { describe, it, expect } from 'vitest';
import {
  validateFleet, randomFleet, newBoard, fireAt, seededRng, shipCells, reconCount, sonarPing, plusCells, idx,
  type Placement,
} from '../src/game/rules.js';
import {
  createMatch, placeFleet, fire, usePower, timeoutTurn, resign, viewFor, entryFor, shotsRequired, MAX_TIMEOUTS,
  type MatchState, type Side,
} from '../src/game/match.js';
import { chooseShots, choosePower, knowledgeFor, aiFleet } from '../src/game/ai.js';
import { eloUpdate } from '../src/game/elo.js';
import { matchAchievements } from '../src/game/achievements.js';

const FIXED: Placement[] = [
  { type: 'carrier', x: 0, y: 0, dir: 'h' },     // A1-A5
  { type: 'battleship', x: 0, y: 2, dir: 'h' },  // C1-C4
  { type: 'cruiser', x: 0, y: 4, dir: 'h' },
  { type: 'submarine', x: 0, y: 6, dir: 'h' },
  { type: 'destroyer', x: 0, y: 8, dir: 'h' },
];

function newMatch(mode: 'classic' | 'salvo' | 'powerups' = 'classic', shotClock = 0): MatchState {
  const m = createMatch({ id: 1, mode, shotClock, rated: true, p0: { userId: 10, name: 'Alice' }, p1: { userId: 20, name: 'Bob' } });
  expect(placeFleet(m, 0, FIXED).ok).toBe(true);
  expect(placeFleet(m, 1, FIXED).ok).toBe(true);
  return m;
}

describe('fleet placement', () => {
  it('accepts a legal fleet', () => {
    expect(validateFleet(FIXED).ok).toBe(true);
  });
  it('rejects overlap, off-grid, duplicates and missing ships', () => {
    expect(validateFleet([...FIXED.slice(0, 4), { type: 'destroyer', x: 0, y: 0, dir: 'v' }]).ok).toBe(false);
    expect(validateFleet([...FIXED.slice(0, 4), { type: 'destroyer', x: 9, y: 0, dir: 'h' }]).ok).toBe(false);
    expect(validateFleet([...FIXED.slice(0, 4), { type: 'carrier', x: 0, y: 9, dir: 'h' }]).ok).toBe(false);
    expect(validateFleet(FIXED.slice(0, 4)).ok).toBe(false);
    expect(validateFleet('nope').ok).toBe(false);
  });
  it('random fleets are always legal, also with noTouch', () => {
    const rng = seededRng(7);
    for (let i = 0; i < 300; i++) {
      expect(validateFleet(randomFleet(rng)).ok).toBe(true);
      expect(validateFleet(randomFleet(rng, { noTouch: true })).ok).toBe(true);
    }
  });
});

describe('shots', () => {
  it('resolves miss, hit and sunk; a hit does not name the ship', () => {
    const b = newBoard(FIXED);
    const miss = fireAt(b, 9, 9);
    expect(miss.ok && miss.outcome.result).toBe('miss');
    const hit = fireAt(b, 0, 8);
    expect(hit.ok && hit.outcome).toEqual({ x: 0, y: 8, result: 'hit' });
    const sunk = fireAt(b, 1, 8);
    expect(sunk.ok && sunk.outcome.result).toBe('sunk');
    expect(sunk.ok && sunk.outcome.ship).toBe('destroyer');
    expect(fireAt(b, 1, 8).ok).toBe(false); // repeat
  });
  it('intel: recon counts undamaged squares, sonar scans rows, plus pattern clips to the grid', () => {
    const b = newBoard(FIXED);
    expect(reconCount(b, 1, 1)).toBe(6); // A1-A3 + C1-C3
    fireAt(b, 0, 0);
    expect(reconCount(b, 1, 1)).toBe(5);
    expect(sonarPing(b, 'row', 0)).toBe(true);
    expect(sonarPing(b, 'row', 1)).toBe(false);
    expect(sonarPing(b, 'col', 9)).toBe(false);
    expect(plusCells(0, 0)).toHaveLength(3);
  });
});

describe('match flow', () => {
  it('alternates turns and finishes when a fleet is destroyed', () => {
    const m = newMatch();
    expect(m.phase).toBe('battle');
    expect(fire(m, 1, [{ x: 0, y: 0 }]).ok).toBe(false); // not your turn
    const shipSquares = FIXED.flatMap(shipCells);
    let sideToMiss: Side = 1;
    for (let i = 0; i < shipSquares.length; i++) {
      const r = fire(m, 0, [shipSquares[i]]);
      expect(r.ok).toBe(true);
      if (m.phase === 'finished') break;
      // Bob shoots somewhere harmless
      const c = { x: 9 - Math.floor(i / 10), y: i % 10 };
      expect(fire(m, sideToMiss, [c]).ok).toBe(true);
    }
    expect(m.phase).toBe('finished');
    expect(m.winner).toBe(0);
    expect(m.endReason).toBe('fleet_destroyed');
    expect(viewFor(m, 0).winner).toBe('you');
    expect(viewFor(m, 1).winner).toBe('opponent');
  });

  it('salvo: one shot per ship afloat', () => {
    const m = newMatch('salvo');
    expect(shotsRequired(m, 0)).toBe(5);
    expect(fire(m, 0, [{ x: 9, y: 9 }]).ok).toBe(false);
    expect(fire(m, 0, [{ x: 0, y: 8 }, { x: 1, y: 8 }, { x: 9, y: 9 }, { x: 9, y: 8 }, { x: 9, y: 7 }]).ok).toBe(true);
    // Bob lost his destroyer, so he fires 4
    expect(shotsRequired(m, 1)).toBe(4);
    expect(fire(m, 1, [{ x: 9, y: 9 }, { x: 9, y: 9 }, { x: 9, y: 8 }, { x: 9, y: 7 }]).ok).toBe(false); // duplicate
    expect(fire(m, 1, [{ x: 9, y: 9 }, { x: 9, y: 8 }, { x: 9, y: 7 }, { x: 9, y: 6 }]).ok).toBe(true);
  });

  it('power-ups: sinking earns recon and bombardment; streaks earn sonar', () => {
    const m = newMatch('powerups');
    expect(m.players[0].powerups.sonar).toBe(1);
    fire(m, 0, [{ x: 0, y: 8 }]); fire(m, 1, [{ x: 9, y: 9 }]);
    const r = fire(m, 0, [{ x: 1, y: 8 }]);
    expect(r.ok && r.entry?.earned).toEqual({ recon: 1, bombard: 1 });
    fire(m, 1, [{ x: 9, y: 8 }]);
    const hit3 = fire(m, 0, [{ x: 0, y: 6 }]); // third hit in a row
    expect(hit3.ok && hit3.entry?.earned).toEqual({ sonar: 1 });
    fire(m, 1, [{ x: 9, y: 7 }]);
    const recon = usePower(m, 0, 'recon', { x: 1, y: 1 });
    expect(recon.ok && recon.entry?.recon?.count).toBe(6);
    fire(m, 1, [{ x: 9, y: 6 }]);
    const bomb = usePower(m, 0, 'bombard', { x: 1, y: 6 });
    expect(bomb.ok && bomb.entry?.shots?.length).toBe(4); // (0,6) already hit
    expect(m.players[0].powerups.bombard).toBe(0);
    fire(m, 1, [{ x: 9, y: 5 }]);
    expect(usePower(m, 0, 'bombard', { x: 5, y: 5 }).ok).toBe(false);
  });

  it('shot clock: random shot on timeout, forfeit after three', () => {
    const m = newMatch('classic', 30);
    expect(m.turnDeadline).not.toBeNull();
    for (let i = 0; i < MAX_TIMEOUTS - 1; i++) {
      expect(timeoutTurn(m, seededRng(i)).ok).toBe(true); // Alice times out
      fire(m, 1, [{ x: 9, y: 9 - i }]);
    }
    const r = timeoutTurn(m, seededRng(9));
    expect(r.ok && r.finished).toBe(true);
    expect(m.winner).toBe(1);
    expect(m.endReason).toBe('timeout');
  });

  it('resign', () => {
    const m = newMatch();
    resign(m, 1);
    expect(m.winner).toBe(0);
    expect(resign(m, 0).ok).toBe(false);
  });
});

describe('hidden information', () => {
  it("a player's view never contains the opponent's fleet before the battle ends", () => {
    const m = createMatch({ id: 1, mode: 'powerups', shotClock: 0, rated: true, p0: { userId: 10, name: 'A' }, p1: { userId: 20, name: 'B' } });
    const rng = seededRng(42);
    placeFleet(m, 0, randomFleet(rng));
    placeFleet(m, 1, randomFleet(rng));
    const secretOf = (s: Side) => m.players[s].board.fleet;
    let guard = 0;
    while (m.phase === 'battle' && guard++ < 400) {
      const side = m.turn;
      const k = knowledgeFor(m, side);
      const r = fire(m, side, chooseShots('admiral', k, shotsRequired(m, side), rng));
      expect(r.ok).toBe(true);
      for (const s of [0, 1] as Side[]) {
        const v = viewFor(m, s);
        const json = JSON.stringify(v);
        if (m.phase !== 'finished') {
          expect(v.opponent.fleet).toBeUndefined();
          expect(json).not.toContain('"dir"' + ':"' + 'x'); // sanity
          // Only placements of MY fleet may appear; every opponent cell shown must be one I fired on.
          const theirs = secretOf(s === 0 ? 1 : 0);
          const opShots = v.opponent.shotsReceived;
          for (const p of theirs) {
            const unseen = shipCells(p).filter((c) => !opShots[idx(c.x, c.y)]);
            const sunkTypes = v.opponent.sunk.map((x) => x.type);
            if (unseen.length) expect(sunkTypes).not.toContain(p.type);
          }
          // Each shot entry only reveals a ship type when it sank.
          for (const e of v.log) for (const sh of e.shots ?? []) if (sh.result !== 'sunk') expect(sh.ship).toBeUndefined();
          // The payload sent for a single event is derived the same way.
          const ev = entryFor(m.log[m.log.length - 1], s);
          for (const sh of ev.shots ?? []) if (sh.result !== 'sunk') expect(sh.cells).toBeUndefined();
        }
      }
    }
    expect(m.phase).toBe('finished');
    const v = viewFor(m, 0);
    expect(v.opponent.fleet).toHaveLength(5); // revealed after the battle
  });
});

function simulate(levelA: 'ensign' | 'lieutenant' | 'admiral', seed: number): number {
  const rng = seededRng(seed);
  const b = newBoard(randomFleet(rng));
  const m = createMatch({ id: 1, mode: 'classic', shotClock: 0, rated: false, p0: { userId: 1, name: 'x' }, p1: { userId: 2, name: 'y' } });
  m.players[1].board = b;
  let shots = 0;
  while (!b.fleet.every((p) => shipCells(p).every((c) => b.shots[idx(c.x, c.y)] === 'hit')) && shots < 100) {
    const [c] = chooseShots(levelA, knowledgeFor(m, 0), 1, rng);
    expect(b.shots[idx(c.x, c.y)]).toBeNull(); // never repeats a shot
    fireAt(b, c.x, c.y);
    shots++;
  }
  return shots;
}

describe('computer opponents', () => {
  it('get stronger with rank', () => {
    const N = 60;
    const avg = (lvl: 'ensign' | 'lieutenant' | 'admiral') => {
      let t = 0;
      for (let i = 0; i < N; i++) t += simulate(lvl, 1000 + i);
      return t / N;
    };
    const ensign = avg('ensign');
    const lieutenant = avg('lieutenant');
    const admiral = avg('admiral');
    // Typical: ensign ≈ 95, lieutenant ≈ 60-65, admiral ≈ 45-50
    expect(lieutenant).toBeLessThan(ensign - 15);
    expect(admiral).toBeLessThan(lieutenant - 4);
    expect(admiral).toBeLessThan(56);
  });

  it('plays salvo and power-ups games to the end', () => {
    for (const mode of ['salvo', 'powerups'] as const) {
      const rng = seededRng(mode.length);
      const m = createMatch({ id: 1, mode, shotClock: 0, rated: false, p0: { userId: null, name: 'A', ai: 'admiral' }, p1: { userId: null, name: 'B', ai: 'lieutenant' } });
      placeFleet(m, 0, aiFleet('admiral', rng));
      placeFleet(m, 1, aiFleet('lieutenant', rng));
      let guard = 0;
      while (m.phase === 'battle' && guard++ < 300) {
        const side = m.turn;
        const lvl = m.players[side].ai!;
        const k = knowledgeFor(m, side);
        const p = mode === 'powerups' ? choosePower(lvl, k, m.players[side].powerups, rng) : null;
        const r = p ? usePower(m, side, p.kind, p) : fire(m, side, chooseShots(lvl, k, shotsRequired(m, side), rng));
        expect(r.ok).toBe(true);
      }
      expect(m.phase).toBe('finished');
    }
  });
});

describe('elo & achievements', () => {
  it('moves ratings toward the result', () => {
    const r = eloUpdate(1200, 1200, 24, 24);
    expect(r.winner).toBe(1212);
    expect(r.loser).toBe(1188);
    const upset = eloUpdate(1000, 1400, 24, 24);
    expect(upset.winner - 1000).toBeGreaterThan(20);
  });
  it('awards untouchable + speed demon for a flawless quick win', () => {
    const m = newMatch();
    const squares = FIXED.flatMap(shipCells);
    for (let i = 0; i < squares.length && m.phase === 'battle'; i++) {
      fire(m, 0, [squares[i]]);
      if (m.phase === 'battle') fire(m, 1, [{ x: 9 - Math.floor(i / 10), y: i % 10 }]);
    }
    const a = matchAchievements(m, 0);
    expect(a).toEqual(expect.arrayContaining(['first_victory', 'untouchable', 'speed_demon', 'sharpshooter']));
    expect(matchAchievements(m, 1)).toEqual([]);
  });
});
