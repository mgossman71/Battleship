import type { EntryView, MatchView } from '../lib/types';
import { sfx } from '../audio/sfx';

/** Sound-only feedback when cinematics are off. */
export function quickSfx(entry: EntryView | null, after: MatchView) {
  if (entry) {
    const shots = entry.shots ?? [];
    if (entry.kind === 'recon') sfx.plane(0, 2);
    else if (entry.kind === 'sonar') sfx.sonar();
    else if (shots.length) {
      sfx.gun(0, entry.by === 'you' ? 0.2 : 0.8);
      const worst = shots.some((s) => s.result === 'sunk') ? 'sunk' : shots.some((s) => s.result === 'hit') ? 'hit' : 'miss';
      if (worst === 'miss') sfx.splash(0.5, 0.7);
      else sfx.explosion(0.5, worst === 'sunk');
      if (worst === 'sunk' && entry.by === 'opponent') sfx.klaxon(1.2, 2);
    }
  }
  if (after.phase === 'finished' && after.winner) {
    if (after.winner === 'you') sfx.victory(1.2);
    else sfx.defeat(1.2);
  }
}
