import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, type ChatMessage, type GameSummary } from '../lib/api';
import { request, getSocket } from '../lib/socket';
import { useAuth } from '../store/auth';
import { useApp } from '../store/app';
import { Panel } from '../components/Panel';
import { Icon } from '../components/icons';
import { MODE_LABEL, MODE_BLURB, AI_LABEL, AI_BLURB } from '../lib/grid';
import type { AiLevel, Mode, OnlineUser } from '../lib/types';
import { sfx } from '../audio/sfx';

const MODES: Mode[] = ['classic', 'salvo', 'powerups'];
const CLOCKS = [0, 30, 60];

function Chips<T extends string | number>({ value, options, onChange, label }: { value: T; options: { v: T; label: string }[]; onChange: (v: T) => void; label?: (v: T) => string }) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((o) => (
        <button key={String(o.v)} className={`chip ${value === o.v ? 'chip-on' : ''}`} onClick={() => { sfx.click(); onChange(o.v); }}>{o.label}</button>
      ))}
    </div>
  );
}

function BattleOptions({ mode, setMode, clock, setClock }: { mode: Mode; setMode: (m: Mode) => void; clock: number; setClock: (c: number) => void }) {
  return (
    <div className="space-y-4">
      <div>
        <div className="label mb-2">Rules of engagement</div>
        <Chips value={mode} onChange={setMode} options={MODES.map((m) => ({ v: m, label: MODE_LABEL[m] }))} />
        <div className="text-[14px] text-muted mt-2">{MODE_BLURB[mode]}</div>
      </div>
      <div>
        <div className="label mb-2">Shot clock</div>
        <Chips value={clock} onChange={setClock} options={CLOCKS.map((c) => ({ v: c, label: c ? `${c} sec` : 'Off' }))} />
      </div>
    </div>
  );
}

export function Lobby() {
  const user = useAuth((s) => s.user);
  const guest = !!user?.guest;
  const online = useApp((s) => s.online);
  const setOutgoing = useApp((s) => s.setOutgoing);
  const toast = useApp((s) => s.pushToast);
  const navigate = useNavigate();
  const [mode, setMode] = useState<Mode>('classic');
  const [clock, setClock] = useState(0);
  const [level, setLevel] = useState<AiLevel>('lieutenant');
  const [busy, setBusy] = useState(false);
  const [active, setActive] = useState<GameSummary[]>([]);
  const [challengeFor, setChallengeFor] = useState<OnlineUser | null>(null);

  useEffect(() => {
    api.games().then((r) => setActive(r.games.filter((g) => g.status !== 'finished'))).catch(() => {});
  }, []);

  const playComputer = async () => {
    setBusy(true);
    const r = await request('game:vsComputer', { level, mode, shotClock: clock });
    setBusy(false);
    if (r.ok) navigate(`/game/${r.gameId}`);
    else toast({ title: 'Could not start', message: r.error, kind: 'error' });
  };

  const others = online.filter((u) => u.id !== user?.id);

  return (
    <div className="space-y-6 animate-fade-up">
      <div className="flex flex-wrap items-end gap-4 justify-between">
        <div>
          <div className="label text-brass">Wardroom</div>
          <h1 className="stencil text-3xl sm:text-4xl text-ink mt-1">Welcome aboard, {user?.username}</h1>
          <div className="teletype text-muted mt-1">All stations report ready. Choose your engagement.</div>
        </div>
        {!guest && (
          <div className="flex gap-6 text-right">
            <Stat label="Classic" value={user?.ratings.classic ?? 1200} />
            <Stat label="Tactical" value={user?.ratings.tactical ?? 1200} />
            <Stat label="Record" value={`${user?.record.wins ?? 0}–${user?.record.losses ?? 0}`} />
          </div>
        )}
      </div>

      {active.length > 0 && (
        <Panel title="Battles in progress" icon={<Icon.crosshair size={16} />} bodyClass="p-3">
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {active.map((g) => (
              <Link key={g.id} to={`/game/${g.id}`} className="flex items-center gap-3 rounded-[4px] border border-line2 bg-abyss/40 px-4 py-3 hover:border-brass/60 transition">
                <span className="w-2 h-2 rounded-full bg-signal animate-pulse" />
                <div className="min-w-0">
                  <div className="text-ink font-semibold truncate">vs {g.opponent}</div>
                  <div className="text-[13px] text-muted">{MODE_LABEL[g.mode]} · {g.status === 'placement' ? 'deploying fleets' : 'engaged'}</div>
                </div>
                <span className="ml-auto text-brass-light text-[13px] uppercase tracking-widest">Resume</span>
              </Link>
            ))}
          </div>
        </Panel>
      )}

      <div className="grid lg:grid-cols-[1.1fr_1fr] gap-6">
        <Panel title="Engage the computer" icon={<Icon.cpu size={16} />}>
          <div className="space-y-5">
            <div>
              <div className="label mb-2">Opposing commander</div>
              <div className="grid grid-cols-3 gap-2">
                {(['ensign', 'lieutenant', 'admiral'] as AiLevel[]).map((l, i) => (
                  <button key={l} onClick={() => { sfx.click(); setLevel(l); }} className={`text-left rounded-[4px] border px-3 py-3 transition ${level === l ? 'border-brass bg-brass-soft shadow-brass' : 'border-line2 bg-abyss/40 hover:border-brass/50'}`}>
                    <div className="flex gap-0.5 text-brass mb-1">{Array.from({ length: i + 1 }, (_, k) => <Icon.star key={k} size={13} fill="currentColor" />)}</div>
                    <div className="stencil text-[15px] text-ink">{AI_LABEL[l]}</div>
                    <div className="text-[13px] text-muted leading-snug mt-0.5">{AI_BLURB[l]}</div>
                  </button>
                ))}
              </div>
            </div>
            <BattleOptions mode={mode} setMode={setMode} clock={clock} setClock={setClock} />
            <button className="btn-brass w-full !py-3 !text-[16px]" disabled={busy} onClick={playComputer}>
              <Icon.anchor size={18} /> Set sail
            </button>
          </div>
        </Panel>

        <div className="space-y-6">
          {!guest && (
            <Panel title="Captains on station" icon={<Icon.radar size={16} />} right={<span className="font-mono text-[13px] text-phosphor">{others.length} contact{others.length === 1 ? '' : 's'}</span>} bodyClass="p-3">
              {others.length === 0 ? (
                <div className="flex items-center gap-4 px-3 py-4">
                  <span className="relative w-14 h-14 rounded-full radar-glass overflow-hidden shrink-0 border border-phosphor/20"><span className="radar-sweep" /></span>
                  <div className="text-muted text-[15px]">No other captains on the scope. Send a friend a guest invitation below, or take on the computer.</div>
                </div>
              ) : (
                <div className="space-y-2 max-h-[280px] overflow-y-auto">
                  {others.map((u) => (
                    <div key={u.id} className="flex items-center gap-3 rounded-[4px] border border-line2 bg-abyss/40 px-4 py-2.5">
                      <span className="w-2 h-2 rounded-full bg-phosphor shadow-glow" />
                      <Link to={`/profile/${u.id}`} className="text-ink font-semibold hover:text-brass-light">{u.username}</Link>
                      <span className="text-[13px] text-muted font-mono">{u.ratings.classic}</span>
                      <button className="btn-steel ml-auto !py-1.5 !px-3 !text-[13px]" onClick={() => setChallengeFor(u)}>Challenge</button>
                    </div>
                  ))}
                </div>
              )}
            </Panel>
          )}
          {!guest && <GuestInvite />}
          {guest && (
            <Panel title="Guest captain" icon={<Icon.user size={16} />}>
              <p className="text-ink2">You're aboard as a guest. You can rematch your host from the battle screen, or practise against the computer. Want rankings and a service record? Ask your host for an invite code and enlist.</p>
            </Panel>
          )}
        </div>
      </div>

      {!guest && <Wardroom />}

      {challengeFor && (
        <ChallengeDialog
          target={challengeFor}
          onClose={() => setChallengeFor(null)}
          onSent={(id, m, c) => { setOutgoing({ id, to: challengeFor, mode: m, shotClock: c }); setChallengeFor(null); }}
        />
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div>
      <div className="label">{label}</div>
      <div className="stencil text-2xl text-brass-light">{value}</div>
    </div>
  );
}

function ChallengeDialog({ target, onClose, onSent }: { target: OnlineUser; onClose: () => void; onSent: (id: string, mode: Mode, clock: number) => void }) {
  const [mode, setMode] = useState<Mode>('classic');
  const [clock, setClock] = useState(30);
  const [rated, setRated] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const send = async () => {
    const r = await request('challenge:send', { to: target.id, mode, shotClock: clock, rated });
    if (r.ok) onSent(r.id, mode, clock);
    else setError(r.error);
  };
  return (
    <div className="fixed inset-0 z-[75] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4" onClick={onClose}>
      <div className="panel w-full max-w-md p-6 animate-pop-in" onClick={(e) => e.stopPropagation()}>
        <div className="label text-brass mb-1">Challenge</div>
        <div className="stencil text-2xl text-ink mb-5">{target.username}</div>
        <BattleOptions mode={mode} setMode={setMode} clock={clock} setClock={setClock} />
        <label className="flex items-center gap-2 mt-4 text-ink2 cursor-pointer">
          <input type="checkbox" checked={rated} onChange={(e) => setRated(e.target.checked)} className="accent-[#c9a24a] w-4 h-4" /> Rated battle (affects Elo)
        </label>
        {error && <div className="text-signal text-[14px] mt-3">{error}</div>}
        <div className="flex gap-3 mt-6">
          <button className="btn-brass flex-1" onClick={send}>Send challenge</button>
          <button className="btn-steel" onClick={onClose}>Cancel</button>
        </div>
      </div>
    </div>
  );
}

function GuestInvite() {
  const [mode, setMode] = useState<Mode>('classic');
  const [clock, setClock] = useState(0);
  const [link, setLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const toast = useApp((s) => s.pushToast);
  const create = async () => {
    try {
      const r = await api.createGuestInvite(mode, clock);
      setLink(`${window.location.origin}/join/${r.token}`);
      setCopied(false);
    } catch (e: any) {
      toast({ title: 'Invite failed', message: e.message, kind: 'error' });
    }
  };
  const copy = async () => {
    if (!link) return;
    try { await navigator.clipboard.writeText(link); setCopied(true); } catch { setCopied(false); }
  };
  return (
    <Panel title="Invite a friend" icon={<Icon.link size={16} />}>
      <p className="text-[15px] text-muted mb-4">Make a one-time link. Your friend picks a callsign and joins: no account needed. You'll be taken to the battle when they arrive.</p>
      {!link ? (
        <>
          <BattleOptions mode={mode} setMode={setMode} clock={clock} setClock={setClock} />
          <button className="btn-steel w-full mt-5" onClick={create}><Icon.link size={16} /> Create invitation link</button>
        </>
      ) : (
        <div className="space-y-3">
          <div className="flex gap-2">
            <input readOnly value={link} className="input font-mono !text-[13px]" onFocus={(e) => e.target.select()} />
            <button className="btn-brass shrink-0" onClick={copy}>{copied ? <Icon.check size={16} /> : <Icon.copy size={16} />} {copied ? 'Copied' : 'Copy'}</button>
          </div>
          <div className="text-[14px] text-muted flex items-center gap-2"><span className="w-2 h-2 rounded-full bg-brass animate-pulse" /> Waiting for your guest… keep this page open.</div>
          <button className="btn-ghost !px-0" onClick={() => setLink(null)}>Make another</button>
        </div>
      )}
    </Panel>
  );
}

function Wardroom() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [text, setText] = useState('');
  const box = useRef<HTMLDivElement>(null);
  const me = useAuth((s) => s.user?.id);
  useEffect(() => {
    api.wardroom().then((r) => setMessages(r.messages)).catch(() => {});
    const s = getSocket();
    const on = (m: ChatMessage) => setMessages((prev) => [...prev.slice(-199), m]);
    s?.on('chat:message', on);
    return () => { s?.off('chat:message', on); };
  }, [getSocket()]);
  useEffect(() => { box.current?.scrollTo({ top: box.current.scrollHeight }); }, [messages]);
  const send = async () => {
    const t = text.trim();
    if (!t) return;
    setText('');
    const r = await request('chat:send', { text: t });
    if (!r.ok) setText(t);
    else sfx.teletype(0, Math.min(30, t.length));
  };
  return (
    <Panel title="Wardroom radio" icon={<Icon.chat size={16} />} bodyClass="p-0">
      <div ref={box} className="h-[220px] overflow-y-auto px-5 py-3 space-y-1.5 bg-abyss/30">
        {messages.length === 0 && <div className="teletype text-muted">Channel open. No traffic yet.</div>}
        {messages.map((m) => (
          <div key={m.id} className="teletype">
            <span className="text-muted">{new Date(m.at.replace(' ', 'T') + 'Z').toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>{' '}
            <span className={m.from.id === me ? 'text-brass-light' : 'text-phosphor'}>{m.from.username}:</span> {m.text}
          </div>
        ))}
      </div>
      <form className="flex gap-2 p-3 border-t border-line" onSubmit={(e) => { e.preventDefault(); send(); }}>
        <input className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder="Transmit to all captains…" maxLength={500} />
        <button className="btn-brass shrink-0">Send</button>
      </form>
    </Panel>
  );
}
