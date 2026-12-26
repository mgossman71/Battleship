import { useEffect, useRef, useState } from 'react';
import type { EntryView, MatchView, ShipType } from '../../lib/types';
import { FLEET, SHIP_NAME, coord, shipCells, idx } from '../../lib/grid';
import { useGame } from '../../store/game';
import { request } from '../../lib/socket';
import { Icon } from '../icons';
import { sfx } from '../../audio/sfx';

/** Status of both fleets: per-ship damage pips. */
export function FleetStatus({ view }: { view: MatchView }) {
  const myHits = (t: ShipType) => {
    const p = view.me.fleet.find((s) => s.type === t);
    return p ? shipCells(p).filter((c) => view.me.shotsReceived[idx(c.x, c.y)] === 'hit').length : 0;
  };
  const enemySunk = new Set(view.opponent.sunk.map((s) => s.type));
  return (
    <div className="grid grid-cols-2 gap-4">
      <div>
        <div className="label mb-2">Your fleet · {view.me.afloat} afloat</div>
        <div className="space-y-1.5">
          {FLEET.map((s) => {
            const h = myHits(s.type);
            const sunk = h >= s.length;
            return (
              <div key={s.type} className={`flex items-center gap-2 ${sunk ? 'opacity-45' : ''}`}>
                <span className={`text-[14px] w-[78px] truncate ${sunk ? 'line-through text-signal' : 'text-ink2'}`}>{s.name}</span>
                <span className="flex gap-[3px]">
                  {Array.from({ length: s.length }, (_, i) => (
                    <span key={i} className={`w-3 h-3 rounded-[2px] border ${i < h ? 'bg-signal border-signal shadow-[0_0_6px_rgba(224,83,63,0.8)]' : 'bg-steel2 border-line2'}`} />
                  ))}
                </span>
              </div>
            );
          })}
        </div>
      </div>
      <div>
        <div className="label mb-2">Enemy · {view.opponent.afloat} afloat</div>
        <div className="space-y-1.5">
          {FLEET.map((s) => {
            const sunk = enemySunk.has(s.type);
            return (
              <div key={s.type} className="flex items-center gap-2">
                <span className={`text-[14px] w-[78px] truncate ${sunk ? 'line-through text-phosphor/70' : 'text-ink2'}`}>{s.name}</span>
                <span className="flex gap-[3px]">
                  {Array.from({ length: s.length }, (_, i) => (
                    <span key={i} className={`w-3 h-3 rounded-[2px] border ${sunk ? 'bg-phosphor/60 border-phosphor' : 'bg-transparent border-phosphor/30'}`} />
                  ))}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function describe(e: EntryView, view: MatchView): string {
  const who = e.by === 'you' ? 'We' : view.opponent.name.split(' (')[0];
  if (e.kind === 'recon' && e.recon) return `${who} flew recon over ${coord(e.recon)}${e.by === 'you' ? `: ${e.recon.count} contact${e.recon.count === 1 ? '' : 's'}` : ''}`;
  if (e.kind === 'sonar' && e.sonar) {
    const line = e.sonar.axis === 'row' ? `row ${'ABCDEFGHIJ'[e.sonar.index]}` : `column ${e.sonar.index + 1}`;
    return `${who} pinged ${line}${e.by === 'you' ? (e.sonar.found ? ': CONTACT' : ': clear') : ''}`;
  }
  const shots = e.shots ?? [];
  const parts = shots.map((s) => `${coord(s)} ${s.result === 'miss' ? 'miss' : s.result === 'hit' ? 'HIT' : `SUNK ${SHIP_NAME[s.ship!].toUpperCase()}`}`);
  const verb = e.kind === 'bombard' ? 'bombarded' : e.kind === 'timeout' ? 'fired blind (clock ran out)' : shots.length > 1 ? 'fired a salvo' : 'fired';
  return `${who} ${verb}: ${parts.join(', ')}`;
}

/** Teletype battle log. */
export function BattleLog({ view }: { view: MatchView }) {
  const box = useRef<HTMLDivElement>(null);
  const n = view.log.length;
  useEffect(() => { box.current?.scrollTo({ top: box.current.scrollHeight, behavior: 'smooth' }); }, [n]);
  return (
    <div ref={box} className="h-[170px] overflow-y-auto rounded-[3px] bg-[#e9e1c9] text-[#2a2418] px-3 py-2 shadow-inner font-type text-[13px] leading-[1.55]" style={{ backgroundImage: 'repeating-linear-gradient(180deg, transparent 0 19px, rgba(120,90,40,0.12) 19px 20px)' }}>
      {n === 0 && <div className="opacity-60">{view.phase === 'placement' ? 'AWAITING FLEET DEPLOYMENT…' : 'ALL STATIONS STANDING BY…'}</div>}
      {view.log.map((e) => {
        const t = new Date(e.at);
        const stamp = `${String(t.getHours()).padStart(2, '0')}${String(t.getMinutes()).padStart(2, '0')}`;
        const bad = e.by === 'opponent' && e.shots?.some((s) => s.result !== 'miss');
        const good = e.by === 'you' && e.shots?.some((s) => s.result !== 'miss');
        return (
          <div key={e.seq} className={bad ? 'text-[#a8352a]' : good ? 'text-[#1d5c33]' : ''}>
            <span className="opacity-60">{stamp}</span> — {describe(e, view)}
            {e.earned && <span className="text-[#7a5a14]"> · earned {Object.entries(e.earned).map(([k, v]) => `${v} ${k}`).join(', ')}</span>}
          </div>
        );
      })}
    </div>
  );
}

const TAUNTS = ['Splash one!', 'Is that all you’ve got?', 'Nice shot, Captain.', 'You sank my pride.', 'Fire for effect!', 'Good game.'];

export function GameChat({ gameId, myId }: { gameId: number; myId: number }) {
  const chat = useGame((s) => s.chat);
  const [text, setText] = useState('');
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { box.current?.scrollTo({ top: box.current.scrollHeight }); }, [chat.length]);
  const send = (t: string) => {
    const v = t.trim();
    if (!v) return;
    request('game:chat', { gameId, text: v });
    sfx.teletype(0, 10);
    setText('');
  };
  return (
    <div>
      <div ref={box} className="h-[110px] overflow-y-auto space-y-1 pr-1">
        {chat.length === 0 && <div className="text-[14px] text-muted">Signal lamp ready. Say something to your opponent.</div>}
        {chat.map((c, i) => (
          <div key={i} className="text-[15px]"><span className={c.from === myId ? 'text-brass-light' : 'text-phosphor'}>{c.name.split(' (')[0]}:</span> <span className="text-ink2">{c.text}</span></div>
        ))}
      </div>
      <div className="flex flex-wrap gap-1.5 my-2">
        {TAUNTS.map((t) => <button key={t} className="text-[12px] px-2 py-0.5 rounded-full border border-line2 text-muted hover:text-ink hover:border-brass/50" onClick={() => send(t)}>{t}</button>)}
      </div>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); send(text); }}>
        <input className="input !py-1.5" value={text} onChange={(e) => setText(e.target.value)} placeholder="Signal…" maxLength={300} />
        <button className="btn-steel !py-1.5 shrink-0">Send</button>
      </form>
    </div>
  );
}

/** Counts down to the turn deadline (which includes a grace period for cinematics). */
export function ShotClock({ deadline, total, mine }: { deadline: number | null; total: number; mine: boolean }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, []);
  const lastTick = useRef(-1);
  if (!deadline || !total) return null;
  const left = Math.max(0, Math.ceil((deadline - now) / 1000));
  const shown = Math.min(total, left);
  const pct = Math.max(0, Math.min(1, shown / total));
  if (mine && shown <= 5 && shown > 0 && lastTick.current !== shown) { lastTick.current = shown; sfx.radar(); }
  return (
    <div className="flex items-center gap-2" title="Shot clock">
      <svg width="34" height="34" viewBox="0 0 36 36">
        <circle cx="18" cy="18" r="15" fill="none" stroke="#24303a" strokeWidth="4" />
        <circle cx="18" cy="18" r="15" fill="none" stroke={shown <= 5 ? '#e0533f' : mine ? '#c9a24a' : '#5cff9d'} strokeWidth="4" strokeDasharray={`${pct * 94.2} 94.2`} transform="rotate(-90 18 18)" strokeLinecap="round" />
      </svg>
      <span className={`font-mono text-[18px] ${shown <= 5 ? 'text-signal animate-blink' : 'text-ink'}`}>{shown}s</span>
    </div>
  );
}

export type AimMode = 'fire' | 'recon' | 'sonar' | 'bombard';

export function PowerBar({ view, aim, setAim, sonarAxis, setSonarAxis, disabled }: { view: MatchView; aim: AimMode; setAim: (a: AimMode) => void; sonarAxis: 'row' | 'col'; setSonarAxis: (a: 'row' | 'col') => void; disabled: boolean }) {
  const p = view.me.powerups;
  const items: { k: AimMode; label: string; icon: JSX.Element; n: number; tip: string }[] = [
    { k: 'recon', label: 'Recon plane', icon: <Icon.plane size={16} />, n: p.recon, tip: 'Counts ship squares in a 3×3 area. Earned by sinking a ship.' },
    { k: 'sonar', label: 'Sonar ping', icon: <Icon.sonar size={16} />, n: p.sonar, tip: 'Reveals whether a row or column holds a ship. Earned every 3 hits in a row.' },
    { k: 'bombard', label: 'Bombardment', icon: <Icon.bomb size={16} />, n: p.bombard, tip: 'Fires on a plus-shaped pattern. Unlocked by your first sinking, once per battle.' },
  ];
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button className={`chip ${aim === 'fire' ? 'chip-on' : ''}`} onClick={() => setAim('fire')}><Icon.crosshair size={15} /> Guns</button>
      {items.map((it) => (
        <button key={it.k} title={it.tip} disabled={disabled || it.n <= 0} className={`chip disabled:opacity-35 disabled:cursor-not-allowed ${aim === it.k ? 'chip-on' : ''}`} onClick={() => setAim(aim === it.k ? 'fire' : it.k)}>
          {it.icon} {it.label} <span className="font-mono text-[12px] px-1.5 rounded bg-black/40">{it.n}</span>
        </button>
      ))}
      {aim === 'sonar' && (
        <span className="flex rounded border border-line2 overflow-hidden ml-1">
          {(['row', 'col'] as const).map((a) => (
            <button key={a} onClick={() => setSonarAxis(a)} className={`px-2.5 py-1 text-[13px] uppercase tracking-wider ${sonarAxis === a ? 'bg-phosphor/20 text-phosphor' : 'text-muted'}`}>{a === 'row' ? 'Row' : 'Column'}</button>
          ))}
        </span>
      )}
    </div>
  );
}
