import { useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../store/auth';
import { useApp } from '../store/app';
import { useSettings, webglAvailable } from '../store/settings';
import { Crest, Icon } from './icons';
import { sfx } from '../audio/sfx';

const links = [
  { to: '/lobby', label: 'Wardroom', icon: Icon.anchor },
  { to: '/ranks', label: 'Rankings', icon: Icon.trophy },
  { to: '/history', label: 'Logbook', icon: Icon.history },
  { to: '/profile', label: 'Service Record', icon: Icon.user },
];

export function TopBar() {
  const user = useAuth((s) => s.user);
  const logout = useAuth((s) => s.logout);
  const online = useApp((s) => s.online);
  const connected = useApp((s) => s.connected);
  const sound = useSettings((s) => s.sound);
  const setSettings = useSettings((s) => s.set);
  const [open, setOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const navigate = useNavigate();
  const guest = !!user?.guest;
  const nav = guest ? [] : [...links, ...(user?.role === 'admin' ? [{ to: '/admin/users', label: 'Admin', icon: Icon.users }] : [])];

  return (
    <header className="sticky top-0 z-40 border-b border-line/80 bg-abyss/85 backdrop-blur-md">
      <div className="h-[3px] bg-gradient-to-r from-brass-dark via-brass-light to-brass-dark opacity-70" />
      <div className="max-w-7xl mx-auto h-14 px-3 sm:px-5 flex items-center gap-3">
        <button onClick={() => navigate(guest ? '/' : '/lobby')} className="flex items-center gap-2.5 shrink-0">
          <Crest size={32} />
          <div className="leading-none text-left">
            <div className="stencil text-[19px] text-ink tracking-[0.2em]">Iron Tide</div>
            <div className="text-[10px] uppercase tracking-[0.32em] text-brass/80 mt-0.5 hidden sm:block">Naval Command</div>
          </div>
        </button>

        <nav className="hidden lg:flex items-center gap-1 ml-6">
          {nav.map((l) => (
            <NavLink
              key={l.to}
              to={l.to}
              className={({ isActive }) =>
                `flex items-center gap-1.5 px-3 py-1.5 rounded-[3px] text-[14px] font-semibold uppercase tracking-[0.14em] transition ${
                  isActive ? 'bg-brass-soft text-brass-light shadow-brass' : 'text-ink2 hover:text-ink hover:bg-white/5'
                }`
              }
            >
              <l.icon size={16} /> {l.label}
            </NavLink>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
          {!connected && <span className="text-[13px] uppercase tracking-widest text-signal animate-blink">Reconnecting…</span>}
          {!guest && (
            <div className="hidden sm:flex items-center gap-2 px-3 py-1 rounded-full border border-phosphor/25 bg-phosphor-deep/50 text-phosphor text-[13px] font-mono" title={online.map((u) => u.username).join(', ')}>
              <span className="w-1.5 h-1.5 rounded-full bg-phosphor shadow-glow animate-pulse" /> {online.length} on station
            </div>
          )}
          <button className="btn-ghost !px-2" title={sound ? 'Mute' : 'Sound on'} onClick={() => { setSettings({ sound: !sound }); if (!sound) setTimeout(() => sfx.click(), 30); }}>
            {sound ? <Icon.volume /> : <Icon.mute />}
          </button>
          <div className="relative">
            <button className="btn-ghost !px-2" title="Settings" onClick={() => setSettingsOpen((v) => !v)}>
              <Icon.settings />
            </button>
            {settingsOpen && <SettingsMenu onClose={() => setSettingsOpen(false)} />}
          </div>
          <div className="hidden sm:block text-right leading-tight pl-1">
            <div className="text-[15px] font-semibold text-ink">{user?.username}</div>
            <div className="text-[11px] uppercase tracking-[0.18em] text-muted">{guest ? 'Guest captain' : `${user?.ratings.classic} classic`}</div>
          </div>
          <button className="btn-ghost !px-2" title="Sign out" onClick={() => logout().then(() => navigate('/login'))}>
            <Icon.logout />
          </button>
          {nav.length > 0 && (
            <button className="btn-ghost !px-2 lg:hidden" onClick={() => setOpen((v) => !v)} aria-label="Menu">
              <Icon.menu />
            </button>
          )}
        </div>
      </div>
      {open && (
        <nav className="lg:hidden border-t border-line bg-abyss/95 px-3 py-2 flex flex-col">
          {nav.map((l) => (
            <NavLink key={l.to} to={l.to} onClick={() => setOpen(false)} className={({ isActive }) => `flex items-center gap-2 px-3 py-3 text-[16px] uppercase tracking-[0.14em] ${isActive ? 'text-brass-light' : 'text-ink2'}`}>
              <l.icon size={18} /> {l.label}
            </NavLink>
          ))}
        </nav>
      )}
    </header>
  );
}

function Seg<T extends string>({ value, options, onChange }: { value: T; options: { v: T; label: string; disabled?: boolean }[]; onChange: (v: T) => void }) {
  return (
    <div className="flex rounded-[4px] border border-line2 overflow-hidden">
      {options.map((o) => (
        <button
          key={o.v}
          disabled={o.disabled}
          onClick={() => onChange(o.v)}
          className={`flex-1 px-2.5 py-1.5 text-[13px] font-semibold uppercase tracking-[0.1em] transition disabled:opacity-30 ${value === o.v ? 'bg-brass-soft text-brass-light' : 'text-ink2 hover:bg-white/5'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function SettingsMenu({ onClose }: { onClose: () => void }) {
  const s = useSettings();
  return (
    <>
      <div className="fixed inset-0 z-40" onClick={onClose} />
      <div className="absolute right-0 mt-2 w-[300px] panel p-4 z-50 animate-pop-in space-y-4">
        <div className="panel-title">Settings</div>
        <div>
          <div className="label mb-1.5 flex items-center gap-1.5"><Icon.film size={14} /> Battle cinematics</div>
          <Seg value={s.cinematics} onChange={(v) => s.set({ cinematics: v })} options={[{ v: 'full', label: 'Full', disabled: !webglAvailable }, { v: 'short', label: 'Short', disabled: !webglAvailable }, { v: 'off', label: 'Off' }]} />
        </div>
        <div>
          <div className="label mb-1.5 flex items-center gap-1.5"><Icon.cube size={14} /> Battle view</div>
          <Seg value={s.view} onChange={(v) => s.set({ view: v })} options={[{ v: '3d', label: 'War room 3D', disabled: !webglAvailable }, { v: 'flat', label: 'Flat charts' }]} />
        </div>
        <div>
          <div className="label mb-1.5">Graphics quality</div>
          <Seg value={s.quality} onChange={(v) => s.set({ quality: v })} options={[{ v: 'auto', label: 'Auto' }, { v: 'high', label: 'High' }, { v: 'medium', label: 'Med' }, { v: 'low', label: 'Low' }]} />
        </div>
        <div>
          <div className="label mb-1.5">Volume</div>
          <input type="range" min={0} max={1} step={0.05} value={s.volume} onChange={(e) => s.set({ volume: Number(e.target.value) })} className="w-full accent-[#c9a24a]" />
        </div>
      </div>
    </>
  );
}
