import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { getSocket, request, subscribeSocket } from '../lib/socket';
import { useAuth } from '../store/auth';
import { useApp } from '../store/app';
import { useGame } from '../store/game';
import { useSettings, webglAvailable } from '../store/settings';
import type { Cell, MatchView, Placement, ShipType } from '../lib/types';
import { FLEET, GRID, MODE_LABEL, SHIP_NAME, fits, idx, inBounds, randomFleet, shipAt, coord, AI_LABEL } from '../lib/grid';
import { FlatBoard, type BoardProps, type Intel } from '../components/game/FlatBoard';
import { BattleLog, FleetStatus, GameChat, PowerBar, ShotClock, type AimMode } from '../components/game/Panels';
import { Panel } from '../components/Panel';
import { Icon } from '../components/icons';
import { sfx } from '../audio/sfx';
import { Splash } from '../App';

const WarRoom = lazy(() => import('../scene/warroom/WarRoom'));
const CinematicOverlay = lazy(() => import('../cinematics/CinematicOverlay'));

export interface BoardsProps {
  own: BoardProps;
  enemy: BoardProps;
  focus: 'own' | 'enemy' | 'both';
  phase: MatchView['phase'];
}

export function Game() {
  const { id } = useParams();
  const gameId = Number(id);
  const user = useAuth((s) => s.user);
  const toast = useApp((s) => s.pushToast);
  const navigate = useNavigate();
  const { view, playing, queue, opponentOnline, rematchOffered, flash } = useGame();
  const viewMode = useSettings((s) => s.view);
  const cine = useSettings((s) => s.cinematics);
  const [error, setError] = useState<string | null>(null);
  const [, setSocketVer] = useState(0);

  // ---- join + live updates ----
  useEffect(() => {
    useGame.getState().reset(gameId);
    const join = async () => {
      const r = await request('game:join', { gameId });
      if (!r.ok) return setError(r.error);
      useGame.getState().setInitial(r.state, r.opponentOnline);
    };
    join();
    const unsub = subscribeSocket(() => setSocketVer((n) => n + 1));
    const s = getSocket();
    if (!s) return unsub;
    const g = useGame.getState;
    const onEvent = (p: any) => p.gameId === gameId && g().enqueue({ entry: p.entry, state: p.state });
    const onState = (st: MatchView) => st.id === gameId && g().enqueue({ entry: null, state: st });
    const onChat = (c: any) => c.gameId === gameId && (g().addChat(c), c.from !== user?.id && sfx.notify());
    const onOpp = (p: any) => p.gameId === gameId && g().setOpponentOnline(p.online);
    const onRematch = (p: any) => { if (p.gameId === gameId) { g().setRematchOffered(p.by); sfx.notify(); } };
    s.on('game:event', onEvent);
    s.on('game:state', onState);
    s.on('game:chat', onChat);
    s.on('game:opponent', onOpp);
    s.on('game:rematch:offered', onRematch);
    s.on('connect', join); // resync after a reconnect
    return () => {
      unsub();
      s.off('game:event', onEvent);
      s.off('game:state', onState);
      s.off('game:chat', onChat);
      s.off('game:opponent', onOpp);
      s.off('game:rematch:offered', onRematch);
      s.off('connect', join);
    };
  }, [gameId, getSocket()]);

  if (error) {
    return (
      <div className="max-w-md mx-auto mt-20 panel p-6 text-center">
        <div className="stencil text-xl text-ink mb-2">Battle not found</div>
        <div className="text-muted mb-5">{error}</div>
        <Link to="/lobby" className="btn-brass">Back to the wardroom</Link>
      </div>
    );
  }
  if (!view || !user) return <Splash />;

  const use3d = viewMode === '3d' && webglAvailable;
  return (
    <>
      {cine !== 'off' && webglAvailable && (
        <Suspense fallback={null}>
          <CinematicOverlay />
        </Suspense>
      )}
      {view.phase === 'placement' && !view.me.ready ? (
        <Placement view={view} gameId={gameId} use3d={use3d} />
      ) : (
        <Battle view={view} gameId={gameId} use3d={use3d} myId={user.id} busy={playing || queue.length > 0} opponentOnline={opponentOnline} rematchOffered={rematchOffered} flash={flash} onExit={() => navigate('/lobby')} toast={toast} />
      )}
    </>
  );
}

// ---------------------------------------------------------------- Boards (3D or flat)

function Boards(props: BoardsProps & { use3d: boolean; enemyLabel: string; ownLabel: string }) {
  const { use3d, own, enemy, focus, phase, enemyLabel, ownLabel } = props;
  if (use3d) {
    return (
      <div className="relative w-full aspect-[16/10] max-h-[74vh] rounded-[6px] overflow-hidden border border-line bg-black shadow-panel">
        <Suspense fallback={<div className="absolute inset-0 flex items-center justify-center teletype text-muted">Lighting the plotting room…</div>}>
          <WarRoom own={own} enemy={enemy} focus={focus} phase={phase} />
        </Suspense>
      </div>
    );
  }
  const showEnemy = phase !== 'placement';
  return (
    <div className={`grid gap-4 ${showEnemy ? 'md:grid-cols-2' : 'max-w-[560px] mx-auto'}`}>
      {showEnemy && (
        <div className={`panel p-3 sm:p-4 ${focus === 'enemy' ? 'shadow-glow border-phosphor/40' : ''}`}>
          <div className="label mb-2 text-phosphor/80 flex items-center gap-2"><Icon.radar size={14} /> {enemyLabel}</div>
          <FlatBoard {...enemy} />
        </div>
      )}
      <div className={`panel p-3 sm:p-4 ${focus === 'own' && showEnemy ? 'shadow-brass' : ''}`}>
        <div className="label mb-2 text-brass/90 flex items-center gap-2"><Icon.ship size={14} /> {ownLabel}</div>
        <FlatBoard {...own} />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Placement

function Placement({ view, gameId, use3d }: { view: MatchView; gameId: number; use3d: boolean }) {
  const [fleet, setFleet] = useState<Placement[]>([]);
  const [holding, setHolding] = useState<{ type: ShipType; dir: 'h' | 'v' } | null>({ type: 'carrier', dir: 'h' });
  const [hover, setHover] = useState<Cell | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const nextUnplaced = (f: Placement[]) => FLEET.find((s) => !f.some((p) => p.type === s.type))?.type ?? null;
  const ghostP = holding && hover ? { type: holding.type, dir: holding.dir, x: hover.x, y: hover.y } : null;
  const ghost = ghostP ? { p: ghostP, valid: fits(ghostP, fleet) } : null;

  const rotate = useCallback(() => {
    setHolding((h) => (h ? { ...h, dir: h.dir === 'h' ? 'v' : 'h' } : h));
    sfx.click();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
      if (e.key === 'r' || e.key === 'R' || e.key === ' ') { e.preventDefault(); rotate(); }
      if (e.key === 'Escape') setHolding(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [rotate]);

  const onCell = (x: number, y: number) => {
    if (holding) {
      const p: Placement = { type: holding.type, dir: holding.dir, x, y };
      if (!fits(p, fleet)) { sfx.error(); return; }
      const next = [...fleet.filter((s) => s.type !== p.type), p];
      setFleet(next);
      sfx.clack();
      const n = nextUnplaced(next);
      setHolding(n ? { type: n, dir: holding.dir } : null);
      return;
    }
    const at = shipAt(fleet, x, y);
    if (at) {
      setFleet(fleet.filter((s) => s.type !== at.type));
      setHolding({ type: at.type, dir: at.dir });
      sfx.click();
    }
  };

  const ready = async () => {
    setBusy(true);
    setErr(null);
    const r = await request('game:place', { gameId, fleet });
    setBusy(false);
    if (!r.ok) setErr(r.error);
    else sfx.clack(0), sfx.clack(0.12);
  };

  const own: BoardProps = {
    variant: 'own', marks: Array(GRID * GRID).fill(null), fleet, ghost, interactive: true,
    onCell, onHover: setHover, onContext: rotate,
  };
  const enemy: BoardProps = { variant: 'enemy', marks: Array(GRID * GRID).fill(null) };
  const done = fleet.length === FLEET.length;

  return (
    <div className="grid lg:grid-cols-[1fr_340px] gap-4 animate-fade-up">
      <div>
        <Boards use3d={use3d} own={own} enemy={enemy} focus="own" phase="placement" enemyLabel="Enemy waters" ownLabel="Your waters: deploy the fleet" />
      </div>
      <div className="space-y-4">
        <Panel title="Deploy your fleet" icon={<Icon.anchor size={16} />}>
          <div className="teletype text-[13px] text-muted mb-3">
            vs {view.opponent.name} · {MODE_LABEL[view.mode]}{view.shotClock ? ` · ${view.shotClock}s clock` : ''}
          </div>
          <div className="space-y-1.5">
            {FLEET.map((s) => {
              const placed = fleet.some((p) => p.type === s.type);
              const held = holding?.type === s.type;
              return (
                <button key={s.type} onClick={() => { const p = fleet.find((f) => f.type === s.type); setFleet(fleet.filter((f) => f.type !== s.type)); setHolding({ type: s.type, dir: p?.dir ?? holding?.dir ?? 'h' }); sfx.click(); }}
                  className={`w-full flex items-center gap-3 rounded-[4px] border px-3 py-2 text-left transition ${held ? 'border-brass bg-brass-soft shadow-brass' : placed ? 'border-line2 bg-abyss/30' : 'border-line2 bg-abyss/50 hover:border-brass/50'}`}>
                  <span className="flex gap-[3px]">{Array.from({ length: s.length }, (_, i) => <span key={i} className={`w-3.5 h-3.5 rounded-[2px] ${placed ? 'bg-[#6f7d85]' : held ? 'bg-brass' : 'bg-steel2 border border-line2'}`} />)}</span>
                  <span className={`font-semibold ${placed ? 'text-muted' : 'text-ink'}`}>{s.name}</span>
                  {placed && <Icon.check size={16} className="ml-auto text-win" />}
                  {held && <span className="ml-auto text-[12px] uppercase tracking-widest text-brass-light">placing</span>}
                </button>
              );
            })}
          </div>
          <div className="grid grid-cols-3 gap-2 mt-4">
            <button className="btn-steel !px-2" onClick={rotate} title="Rotate (R, Space or right-click)"><Icon.rotate size={16} /> Rotate</button>
            <button className="btn-steel !px-2" onClick={() => { setFleet(randomFleet()); setHolding(null); sfx.clack(); }}><Icon.shuffle size={16} /> Random</button>
            <button className="btn-steel !px-2" onClick={() => { setFleet([]); setHolding({ type: 'carrier', dir: 'h' }); }}>Clear</button>
          </div>
          <div className="text-[13px] text-muted mt-3">Click the chart to place the highlighted ship. Click a placed ship to pick it up. <kbd className="font-mono text-ink2">R</kbd> rotates.</div>
          {err && <div className="text-signal text-[14px] mt-3">{err}</div>}
          <button className="btn-brass w-full !py-3 mt-4" disabled={!done || busy} onClick={ready}>
            {done ? 'Fleet ready · Battle stations' : `Place ${FLEET.length - fleet.length} more`}
          </button>
        </Panel>
        <Panel title="Orders" icon={<Icon.flag size={16} />} bodyClass="p-4">
          <OrdersText view={view} />
        </Panel>
      </div>
    </div>
  );
}

function OrdersText({ view }: { view: MatchView }) {
  return (
    <div className="text-[15px] text-ink2 space-y-1.5">
      {view.mode === 'classic' && <p>One shot per turn. A hit doesn't say which ship; a sinking does. Sink all five to win.</p>}
      {view.mode === 'salvo' && <p>Each turn you fire one shot for every ship you still have afloat. Lose ships and your salvos shrink.</p>}
      {view.mode === 'powerups' && <p>Sink ships to earn recon planes and unlock a bombardment. Three hits in a row earn a sonar ping. You start with one ping.</p>}
      {view.shotClock > 0 && <p className="text-muted">Shot clock: {view.shotClock}s per turn. When it runs out a shot is fired at random; three timeouts forfeit.</p>}
    </div>
  );
}

// ---------------------------------------------------------------- Battle

function Battle({ view, gameId, use3d, myId, busy, opponentOnline, rematchOffered, flash, onExit, toast }: {
  view: MatchView; gameId: number; use3d: boolean; myId: number; busy: boolean; opponentOnline: boolean;
  rematchOffered: string | null; flash: ReturnType<typeof useGame.getState>['flash']; onExit: () => void; toast: (t: any) => void;
}) {
  const [aim, setAim] = useState<AimMode>('fire');
  const [sonarAxis, setSonarAxis] = useState<'row' | 'col'>('row');
  const [targets, setTargets] = useState<Cell[]>([]);
  const [hover, setHover] = useState<Cell | null>(null);
  const [sending, setSending] = useState(false);
  const [confirmResign, setConfirmResign] = useState(false);
  const [rematchWaiting, setRematchWaiting] = useState(false);

  const myTurn = view.phase === 'battle' && view.turn === 'you';
  const canAct = myTurn && !busy && !sending;
  const need = aim === 'fire' ? view.shotsRequired : 1;
  const marks = view.opponent.shotsReceived;

  useEffect(() => { setTargets([]); setAim('fire'); }, [view.turnNo]);
  useEffect(() => { if (myTurn && !busy) sfx.radar(); }, [myTurn, busy]);

  const execute = useCallback(async (cells: Cell[] = targets) => {
    if (!canAct || cells.length !== need) return;
    setSending(true);
    let r;
    if (aim === 'fire') r = await request('game:fire', { gameId, cells });
    else if (aim === 'sonar') r = await request('game:power', { gameId, kind: 'sonar', axis: sonarAxis, index: sonarAxis === 'row' ? cells[0].y : cells[0].x });
    else r = await request('game:power', { gameId, kind: aim, x: cells[0].x, y: cells[0].y });
    setSending(false);
    if (!r.ok) { sfx.error(); toast({ title: 'Belay that', message: r.error, kind: 'error' }); return; }
    setTargets([]);
    setAim('fire');
  }, [canAct, need, aim, gameId, sonarAxis, targets]);

  const onEnemyCell = (x: number, y: number) => {
    if (!canAct) return;
    const same = targets.some((t) => t.x === x && t.y === y);
    if (aim === 'fire') {
      if (marks[idx(x, y)]) { sfx.error(); return; }
      if (need === 1) {
        if (same) { execute([{ x, y }]); return; }
        setTargets([{ x, y }]);
      } else {
        if (same) setTargets(targets.filter((t) => !(t.x === x && t.y === y)));
        else if (targets.length < need) setTargets([...targets, { x, y }]);
        else { sfx.error(); return; }
      }
      sfx.click();
      return;
    }
    if (same) { execute([{ x, y }]); return; }
    setTargets([{ x, y }]);
    sfx.click();
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
      if (e.key === 'Enter') execute();
      if (e.key === 'Escape') { setTargets([]); setAim('fire'); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [execute]);

  // Aim highlight on the enemy board.
  const enemyHighlight = useMemo(() => {
    const c = hover;
    if (!c || !canAct) return [];
    if (aim === 'recon') { const out: Cell[] = []; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (inBounds(c.x + dx, c.y + dy)) out.push({ x: c.x + dx, y: c.y + dy }); return out; }
    if (aim === 'bombard') return [c, { x: c.x + 1, y: c.y }, { x: c.x - 1, y: c.y }, { x: c.x, y: c.y + 1 }, { x: c.x, y: c.y - 1 }].filter((p) => inBounds(p.x, p.y));
    if (aim === 'sonar') return Array.from({ length: GRID }, (_, i) => (sonarAxis === 'row' ? { x: i, y: c.y } : { x: c.x, y: i }));
    return [c];
  }, [hover, aim, sonarAxis, canAct]);

  const intel: Intel[] = useMemo(() => view.log.filter((e) => e.by === 'you').flatMap((e): Intel[] => {
    if (e.recon) return [{ kind: 'recon', ...e.recon }];
    if (e.sonar) return [{ kind: 'sonar', ...e.sonar }];
    return [];
  }), [view.log.length]);

  const finished = view.phase === 'finished';
  const enemy: BoardProps = {
    variant: 'enemy', marks, sunk: view.opponent.sunk, fleet: finished ? view.opponent.fleet : undefined,
    highlight: enemyHighlight, targets, intel, interactive: canAct, onCell: onEnemyCell, onHover: setHover,
    flash: flash?.board === 'enemy' ? flash : null,
  };
  const own: BoardProps = { variant: 'own', marks: view.me.shotsReceived, fleet: view.me.fleet, flash: flash?.board === 'own' ? flash : null };
  const focus = finished ? 'both' : myTurn ? 'enemy' : 'own';

  const fireLabel = aim === 'fire'
    ? need > 1 ? `Fire salvo (${targets.length}/${need})` : targets.length ? `Fire on ${coord(targets[0])}` : 'Pick a target'
    : aim === 'recon' ? (targets.length ? `Launch recon over ${coord(targets[0])}` : 'Pick the recon area')
    : aim === 'sonar' ? (targets.length ? `Ping ${sonarAxis === 'row' ? `row ${'ABCDEFGHIJ'[targets[0].y]}` : `column ${targets[0].x + 1}`}` : `Pick a ${sonarAxis === 'row' ? 'row' : 'column'}`)
    : targets.length ? `Bombard ${coord(targets[0])}` : 'Pick the bombardment centre';

  const rematch = async () => {
    const r = await request('game:rematch', { gameId });
    if (!r.ok) toast({ title: 'Rematch', message: r.error, kind: 'error' });
    else if (r.waiting) setRematchWaiting(true);
  };

  const oppName = view.opponent.name;
  const status = finished
    ? view.winner === 'you' ? 'Victory' : view.winner ? 'Defeat' : 'Abandoned'
    : view.phase === 'placement' ? 'Waiting for the enemy fleet to deploy…'
    : busy ? 'Incoming reports…'
    : myTurn ? (need > 1 && aim === 'fire' ? `Your salvo: pick ${need} targets` : 'Your turn: fire when ready') : `${oppName.split(' (')[0]} is taking aim…`;

  return (
    <div className="space-y-3 animate-fade-up">
      {/* Command strip */}
      <div className="panel px-4 py-2.5 flex flex-wrap items-center gap-x-5 gap-y-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className={`w-2 h-2 rounded-full ${view.opponent.ai || opponentOnline ? 'bg-phosphor shadow-glow' : 'bg-muted'}`} title={opponentOnline ? 'Online' : 'Offline'} />
          <span className="text-ink font-semibold truncate">vs {oppName}</span>
          {view.opponent.ai && <span className="text-[12px] text-muted uppercase tracking-widest">{AI_LABEL[view.opponent.ai]}</span>}
          {!view.opponent.ai && !opponentOnline && <span className="text-[12px] text-signal uppercase tracking-widest">signal lost</span>}
        </div>
        <div className="text-[13px] text-muted uppercase tracking-[0.16em]">{MODE_LABEL[view.mode]}{view.rated ? ' · rated' : ''}</div>
        <div className={`stencil text-[17px] sm:text-[19px] ${finished ? (view.winner === 'you' ? 'text-brass-light' : 'text-signal') : myTurn && !busy ? 'text-brass-light' : 'text-ink2'}`}>
          {myTurn && !busy && !finished && <span className="inline-block w-2.5 h-2.5 rounded-full bg-signal mr-2 animate-blink align-middle" />}
          {status}
        </div>
        <div className="ml-auto flex items-center gap-3">
          {view.phase === 'battle' && <ShotClock deadline={view.turnDeadline} total={view.shotClock} mine={myTurn} />}
          {!finished && (confirmResign
            ? <span className="flex items-center gap-2"><span className="text-[14px] text-ink2">Strike colours?</span><button className="btn-danger !py-1 !px-3" onClick={() => { request('game:resign', { gameId }); setConfirmResign(false); }}>Resign</button><button className="btn-ghost !py-1" onClick={() => setConfirmResign(false)}>No</button></span>
            : <button className="btn-ghost !py-1 !px-2 text-[13px]" onClick={() => setConfirmResign(true)}><Icon.flag size={15} /> Resign</button>)}
        </div>
      </div>

      <div className="grid xl:grid-cols-[1fr_360px] gap-3">
        <div className="space-y-3 min-w-0">
          <Boards use3d={use3d} own={own} enemy={enemy} focus={focus} phase={view.phase} enemyLabel={`Enemy waters · ${oppName.split(' (')[0]}`} ownLabel="Your waters" />
          {!finished && view.phase === 'battle' && (
            <div className="panel px-4 py-3 flex flex-wrap items-center gap-3">
              {view.mode === 'powerups' ? <PowerBar view={view} aim={aim} setAim={(a) => { setAim(a); setTargets([]); }} sonarAxis={sonarAxis} setSonarAxis={setSonarAxis} disabled={!canAct} /> : <div className="text-[14px] text-muted">{view.mode === 'salvo' ? `Salvo: ${view.me.afloat} ship${view.me.afloat === 1 ? '' : 's'} afloat = ${view.me.afloat} shots` : 'Click a square to aim, click again (or press Enter) to fire.'}</div>}
              <div className="ml-auto flex items-center gap-2">
                {targets.length > 0 && <button className="btn-ghost" onClick={() => setTargets([])}>Clear</button>}
                <button className="btn-fire !px-6 !py-2.5 min-w-[200px]" disabled={!canAct || targets.length !== need} onClick={() => execute()}>
                  <Icon.crosshair size={18} /> {fireLabel}
                </button>
              </div>
            </div>
          )}
          {finished && !busy && <ResultCard view={view} gameId={gameId} onRematch={rematch} rematchWaiting={rematchWaiting} rematchOffered={rematchOffered} onExit={onExit} />}
        </div>

        <div className="space-y-3">
          <Panel title="Fleet status" icon={<Icon.ship size={16} />} bodyClass="p-4"><FleetStatus view={view} /></Panel>
          <Panel title="Battle log" icon={<Icon.history size={16} />} bodyClass="p-3"><BattleLog view={view} /></Panel>
          {!view.opponent.ai && <Panel title="Signal lamp" icon={<Icon.chat size={16} />} bodyClass="p-4"><GameChat gameId={gameId} myId={myId} /></Panel>}
          {view.phase === 'placement' && <Panel title="Orders" icon={<Icon.flag size={16} />} bodyClass="p-4"><OrdersText view={view} /></Panel>}
        </div>
      </div>
    </div>
  );
}

function ResultCard({ view, gameId, onRematch, rematchWaiting, rematchOffered, onExit }: { view: MatchView; gameId: number; onRematch: () => void; rematchWaiting: boolean; rematchOffered: string | null; onExit: () => void }) {
  const won = view.winner === 'you';
  const acc = view.me.shotsFired ? Math.round((view.me.hits / view.me.shotsFired) * 100) : 0;
  const reason = view.endReason === 'abandoned' ? 'This battle was abandoned.' : view.endReason === 'resign' ? (won ? 'The enemy struck their colours.' : 'You struck your colours.')
    : view.endReason === 'timeout' ? (won ? 'The enemy ran out the clock.' : 'You ran out the clock.')
    : won ? 'Every enemy ship has been sent to the bottom.' : 'Your fleet has been destroyed.';
  return (
    <div className={`panel p-5 sm:p-6 animate-pop-in ${won ? 'shadow-brass' : ''}`}>
      <div className="flex flex-wrap items-center gap-6">
        <div>
          <div className={`stencil text-4xl ${won ? 'text-brass-light' : view.winner ? 'text-signal' : 'text-muted'}`}>{won ? 'Victory' : view.winner ? 'Defeat' : 'Adrift'}</div>
          <div className="teletype text-ink2 mt-1">{reason}</div>
        </div>
        <div className="flex gap-6">
          <div><div className="label">Shots</div><div className="stencil text-2xl text-ink">{view.me.shotsFired}</div></div>
          <div><div className="label">Hits</div><div className="stencil text-2xl text-ink">{view.me.hits}</div></div>
          <div><div className="label">Accuracy</div><div className="stencil text-2xl text-ink">{acc}%</div></div>
          <div><div className="label">Best streak</div><div className="stencil text-2xl text-ink">{view.me.bestStreak}</div></div>
        </div>
        <div className="ml-auto flex flex-wrap gap-2">
          <button className="btn-brass" onClick={onRematch} disabled={rematchWaiting}>
            {rematchOffered ? `Accept ${rematchOffered.split(' (')[0]}'s rematch` : rematchWaiting ? 'Waiting for opponent…' : 'Rematch'}
          </button>
          <Link to={`/history/${gameId}`} className="btn-steel"><Icon.film size={16} /> Replay</Link>
          <button className="btn-ghost" onClick={onExit}>Wardroom</button>
        </div>
      </div>
    </div>
  );
}

export { SHIP_NAME };
