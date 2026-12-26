import { shipsAfloat, isSunk } from './rules.js';
import type { MatchState, Side } from './match.js';

export interface AchievementDef { slug: string; title: string; description: string; icon: string }

export const ACHIEVEMENTS: AchievementDef[] = [
  { slug: 'first_victory', title: 'First Victory', description: 'Win your first battle.', icon: 'anchor' },
  { slug: 'sharpshooter', title: 'Sharpshooter', description: 'Land 5 hits in a row.', icon: 'crosshair' },
  { slug: 'untouchable', title: 'Untouchable', description: 'Win without losing a single ship.', icon: 'shield' },
  { slug: 'comeback', title: 'Last Ship Standing', description: 'Win with only your Destroyer still afloat.', icon: 'flag' },
  { slug: 'admiral_slayer', title: 'Admiral Slayer', description: 'Defeat the Admiral (hard computer).', icon: 'star' },
  { slug: 'speed_demon', title: 'Speed Demon', description: 'Win a classic battle firing fewer than 40 shots.', icon: 'bolt' },
  { slug: 'salvo_master', title: 'Broadside', description: 'Win a Salvo battle.', icon: 'burst' },
  { slug: 'tactician', title: 'Tactician', description: 'Win a Power-ups battle.', icon: 'radar' },
  { slug: 'fleet_admiral', title: 'Fleet Admiral', description: 'Win 10 battles.', icon: 'medal' },
];

/** Achievements earned by `side` in a finished match (career ones are checked by the caller). */
export function matchAchievements(m: MatchState, side: Side): string[] {
  if (m.phase !== 'finished') return [];
  const me = m.players[side];
  const op = m.players[side === 0 ? 1 : 0];
  const won = m.winner === side;
  const out: string[] = [];
  if (me.bestStreak >= 5) out.push('sharpshooter');
  if (!won) return out;
  out.push('first_victory');
  if (m.endReason === 'fleet_destroyed') {
    if (me.board.fleet.every((p) => !isSunk(me.board, p))) out.push('untouchable');
    const afloat = shipsAfloat(me.board);
    if (afloat.length === 1 && afloat[0].type === 'destroyer') out.push('comeback');
    if (m.mode === 'classic' && me.shotsFired < 40) out.push('speed_demon');
  }
  if (op.ai === 'admiral') out.push('admiral_slayer');
  if (m.mode === 'salvo') out.push('salvo_master');
  if (m.mode === 'powerups') out.push('tactician');
  return out;
}
