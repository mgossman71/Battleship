import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, type Replay as R } from '../lib/api';
import type { ShotMark, SunkShip } from '../lib/types';
import { GRID, idx, shipAt, shipCells, sectionOf, coord, MODE_LABEL, SHIP_NAME } from '../lib/grid';
import { FlatBoard } from '../components/game/FlatBoard';
import { Panel } from '../components/Panel';
import { Icon } from '../components/icons';
import { playClips } from '../cinematics/director';
import type { Clip } from '../cinematics/clips';
import { useSettings, webglAvailable } from '../store/settings';

const CinematicOverlay = lazy(() => import('../cinematics/CinematicOverlay'));

/** Step through a finished battle with both fleets revealed. */
export function Replay() {
  const { id } = useParams();
  const [r, setR] = useState<R | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [heat, setHeat] = useState(false);
  const cine = useSettings((s) => s.cinematics);

  useEffect(() => {
    api.replay(Number(id)).then((d) => { setR(d); setStep(d.log.length); }).catch((e) => setErr(e.message));
  }, [id]);

  useEffect(() => {
    if (!playing || !r) return;
    if (step >= r.log.length) { setPlaying(false); return; }
    const t = setTimeout(() => setStep((s) => s + 1), 650);
    return () => clearTimeout(t);
  }, [playing, step, r]);

  const viewer = r?.viewer ?? 0;
  const other = viewer === 0 ? 1 : 0;

  const boards = useMemo(() => {
    if (!r) return null;
    // marks[side] = shots received BY that side
    const marks: ShotMark[][] = [Array(GRID * GRID).fill(null), Array(GRID * GRID).fill(null)];
    const order: (number | null)[][] = [Array(GRID * GRID).fill(null), Array(GRID * GRID).fill(null)];
    const counts = [0, 0];
    for (const e of r.log.slice(0, step)) {
      const target = e.by === 0 ? 1 : 0;
      for (const s of e.shots ?? []) {
        marks[target][idx(s.x, s.y)] = s.result === 'miss' ? 'miss' : 'hit';
        order[target][idx(s.x, s.y)] = counts[target]++;
      }
    }
    const sunkOf = (side: 0 | 1): SunkShip[] => r.players[side].fleet
      .filter((p) => shipCells(p).every((c) => marks[side][idx(c.x, c.y)] === 'hit'))
      .map((p) => ({ type: p.type, cells: shipCells(p) }));
    const heatOf = (side: 0 | 1) => order[side].map((v) => (v === null ? null : v / Math.max(1, counts[side] - 1)));
    return { marks, sunkOf, heatOf };
  }, [r, step]);

  if (err) return <div className="panel p-6 text-muted">{err}</div>;
  if (!r || !boards) return <div className="teletype text-muted">Developing the film…</div>;

  const current = step > 0 ? r.log[step - 1] : null;
  const won = r.winner === viewer;

  const replayCinematic = () => {
    if (!current) return;
    const shots = current.shots ?? [];
    const target = current.by === 0 ? 1 : 0;
    const fleet = r.players[target].fleet;
    const clips: Clip[] = [];
    if (current.recon) clips.push({ kind: 'recon', view: 'attacker', area: coord(current.recon), count: current.recon.count });
    else if (current.sonar) clips.push({ kind: 'sonar', view: 'attacker', line: current.sonar.axis === 'row' ? `row ${'ABCDEFGHIJ'[current.sonar.index]}` : `column ${current.sonar.index + 1}`, found: current.sonar.found });
    else if (shots.length > 1) clips.push({ kind: 'salvo', view: 'attacker', bombard: current.kind === 'bombard', results: shots.map((s) => s.result) });
    else if (shots[0]) {
      const s = shots[0];
      const p = shipAt(fleet, s.x, s.y);
      const prior = boards.marks[target];
      if (s.result === 'miss' || !p) clips.push({ kind: 'miss', view: 'attacker', cell: coord(s) });
      else if (s.result === 'sunk') clips.push({ kind: 'sink', view: 'attacker', cell: coord(s), ship: p.type, section: sectionOf(p, s.x, s.y), damage: shipCells(p).map((_, i) => i) });
      else clips.push({ kind: 'hit', view: 'defender', cell: coord(s), ship: p.type, section: sectionOf(p, s.x, s.y), damage: shipCells(p).map((c, i) => (prior[idx(c.x, c.y)] === 'hit' && !(c.x === s.x && c.y === s.y) ? i : -1)).filter((i) => i >= 0) });
    }
    playClips(clips);
  };

  const describe = (e: NonNullable<typeof current>) => {
    const who = r.players[e.by].name;
    if (e.recon) return `${who}: recon over ${coord(e.recon)} → ${e.recon.count}`;
    if (e.sonar) return `${who}: sonar ${e.sonar.axis} ${e.sonar.axis === 'row' ? 'ABCDEFGHIJ'[e.sonar.index] : e.sonar.index + 1} → ${e.sonar.found ? 'contact' : 'clear'}`;
    return `${who}: ${(e.shots ?? []).map((s) => `${coord(s)} ${s.result === 'sunk' ? `SUNK ${SHIP_NAME[s.ship!]}` : s.result}`).join(', ')}`;
  };

  return (
    <div className="space-y-4 animate-fade-up">
      {cine !== 'off' && webglAvailable && <Suspense fallback={null}><CinematicOverlay /></Suspense>}
      <div className="flex flex-wrap items-end gap-4">
        <div>
          <div className="label text-brass">Newsreel · Battle #{r.id}</div>
          <h1 className="stencil text-3xl text-ink mt-1">{r.players[0].name} vs {r.players[1].name}</h1>
          <div className="teletype text-muted">{MODE_LABEL[r.mode]} · {r.winner === null ? 'Abandoned' : r.viewer !== null ? (won ? 'Victory' : 'Defeat') : `${r.players[r.winner].name} won`} · {r.endReason.replace('_', ' ')}</div>
        </div>
        <Link to="/history" className="btn-ghost ml-auto"><Icon.back size={16} /> Logbook</Link>
      </div>
      <div className="panel px-4 py-3 flex flex-wrap items-center gap-3">
        <button className="btn-steel !px-3" onClick={() => setStep(0)}>⏮</button>
        <button className="btn-steel !px-3" onClick={() => setStep((s) => Math.max(0, s - 1))}><Icon.back size={16} /></button>
        <button className="btn-brass !px-4" onClick={() => { if (step >= r.log.length) setStep(0); setPlaying((p) => !p); }}>{playing ? 'Pause' : 'Play'}</button>
        <button className="btn-steel !px-3" onClick={() => setStep((s) => Math.min(r.log.length, s + 1))}><Icon.next size={16} /></button>
        <input type="range" min={0} max={r.log.length} value={step} onChange={(e) => { setPlaying(false); setStep(Number(e.target.value)); }} className="flex-1 min-w-[160px] accent-[#c9a24a]" />
        <span className="font-mono text-ink2 text-[14px]">{step}/{r.log.length}</span>
        <label className="flex items-center gap-2 text-ink2 text-[14px] cursor-pointer"><input type="checkbox" checked={heat} onChange={(e) => setHeat(e.target.checked)} className="accent-[#c9a24a]" /> Heat map</label>
        {current && cine !== 'off' && webglAvailable && current.kind !== 'timeout' && <button className="btn-steel !px-3" onClick={replayCinematic}><Icon.film size={16} /> Watch</button>}
      </div>
      <div className="teletype text-ink2 min-h-[1.6em]">{current ? describe(current) : 'Opening positions.'}</div>
      <div className="grid md:grid-cols-2 gap-4">
        {([other, viewer] as (0 | 1)[]).map((side) => (
          <div key={side} className="panel p-4">
            <div className="label mb-2">{r.players[side].name}'s waters · {r.players[side === 0 ? 1 : 0].shotsFired} shots received</div>
            <FlatBoard variant="own" marks={boards.marks[side]} fleet={r.players[side].fleet} heat={heat ? boards.heatOf(side) : undefined}
              flash={current && current.by !== side && current.shots ? { cells: current.shots, seq: step } : null} />
          </div>
        ))}
      </div>
      <div className="grid sm:grid-cols-2 gap-4">
        {r.players.map((p, i) => (
          <Panel key={i} title={p.name} bodyClass="p-4">
            <div className="flex gap-6">
              <div><div className="label">Shots</div><div className="stencil text-xl">{p.shotsFired}</div></div>
              <div><div className="label">Hits</div><div className="stencil text-xl">{p.hits}</div></div>
              <div><div className="label">Accuracy</div><div className="stencil text-xl">{p.shotsFired ? Math.round((p.hits / p.shotsFired) * 100) : 0}%</div></div>
              <div><div className="label">Best streak</div><div className="stencil text-xl">{p.bestStreak}</div></div>
            </div>
          </Panel>
        ))}
      </div>
    </div>
  );
}
