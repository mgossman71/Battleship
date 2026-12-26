import { lazy, Suspense } from 'react';
import { playClips } from '../cinematics/director';
import type { Clip } from '../cinematics/clips';
import type { ShipType } from '../lib/types';
import { Panel } from '../components/Panel';
import { webglAvailable } from '../store/settings';

const CinematicOverlay = lazy(() => import('../cinematics/CinematicOverlay'));
const SHIPS: ShipType[] = ['carrier', 'battleship', 'cruiser', 'submarine', 'destroyer'];

/** Preview every cinematic without playing a battle. */
export function Lab() {
  const groups: { title: string; clips: { label: string; clip: Clip }[] }[] = [
    { title: 'Your shots', clips: [
      { label: 'Miss', clip: { kind: 'miss', view: 'attacker', cell: 'E-5' } },
      { label: 'Hit', clip: { kind: 'hit', view: 'attacker', cell: 'E-5' } },
      { label: 'Salvo (5)', clip: { kind: 'salvo', view: 'attacker', results: ['miss', 'hit', 'miss', 'hit', 'miss'] } },
      { label: 'Bombardment', clip: { kind: 'salvo', view: 'attacker', bombard: true, results: ['hit', 'miss', 'hit', 'miss', 'miss'] } },
      { label: 'Recon plane', clip: { kind: 'recon', view: 'attacker', area: 'D-4', count: 2 } },
      { label: 'Sonar ping', clip: { kind: 'sonar', view: 'attacker', line: 'row C', found: true } },
    ] },
    { title: 'Enemy shots at you', clips: [
      { label: 'Near miss', clip: { kind: 'miss', view: 'defender', cell: 'B-2', ship: 'battleship', shipDamage: [1] } },
      ...SHIPS.map((s) => ({ label: `${s} hit`, clip: { kind: 'hit', view: 'defender', cell: 'C-3', ship: s, section: 1, damage: [0] } as Clip })),
    ] },
    { title: 'Sinkings', clips: SHIPS.map((s) => ({ label: s, clip: { kind: 'sink', view: 'attacker', cell: 'F-6', ship: s, section: 0, damage: [] } as Clip })) },
    { title: 'Endings', clips: [
      { label: 'Victory', clip: { kind: 'win', ships: ['battleship', 'cruiser', 'destroyer'], damage: { battleship: [1] } } },
      { label: 'Defeat', clip: { kind: 'lose', ship: 'carrier' } },
    ] },
  ];
  return (
    <div className="space-y-5 animate-fade-up">
      {webglAvailable && <Suspense fallback={null}><CinematicOverlay /></Suspense>}
      <div>
        <div className="label text-brass">Film archive</div>
        <h1 className="stencil text-3xl text-ink mt-1">Cinematic lab</h1>
        <div className="teletype text-muted">Preview every battle cinematic. Uses your Full / Short setting.</div>
      </div>
      {groups.map((g) => (
        <Panel key={g.title} title={g.title}>
          <div className="flex flex-wrap gap-2">
            {g.clips.map((c) => <button key={c.label} className="btn-steel capitalize" onClick={() => playClips([c.clip])}>{c.label}</button>)}
          </div>
        </Panel>
      ))}
    </div>
  );
}
