import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { api, type Profile as P } from '../lib/api';
import { Panel } from '../components/Panel';
import { Icon } from '../components/icons';
import { useAuth } from '../store/auth';

const ICONS: Record<string, (p: any) => JSX.Element> = {
  anchor: Icon.anchor, crosshair: Icon.crosshair, shield: Icon.shield, flag: Icon.flag, star: Icon.star, bolt: Icon.bolt, burst: Icon.burst, radar: Icon.radar, medal: Icon.medal,
};

function Sparkline({ points }: { points: number[] }) {
  if (points.length < 2) return <div className="text-[14px] text-muted">Play rated battles to chart your rating.</div>;
  const min = Math.min(...points) - 10, max = Math.max(...points) + 10;
  const W = 300, H = 70;
  const d = points.map((p, i) => `${(i / (points.length - 1)) * W},${H - ((p - min) / (max - min)) * H}`).join(' ');
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-[70px]">
      <polyline points={d} fill="none" stroke="#c9a24a" strokeWidth="2" />
      <polyline points={`0,${H} ${d} ${W},${H}`} fill="rgba(201,162,74,0.12)" stroke="none" />
    </svg>
  );
}

export function Profile() {
  const { id } = useParams();
  const me = useAuth((s) => s.user);
  const [p, setP] = useState<P | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [codes, setCodes] = useState<{ code: string; created_at: string; used_by: string | null }[]>([]);
  const self = !id || Number(id) === me?.id;
  useEffect(() => {
    setP(null);
    api.profile(id ? Number(id) : 'me').then(setP).catch((e) => setErr(e.message));
    if (self) api.invites().then((r) => setCodes(r.invites)).catch(() => {});
  }, [id]);
  if (err) return <div className="panel p-6 text-muted">{err}</div>;
  if (!p) return <div className="teletype text-muted">Retrieving service record…</div>;
  const s = p.stats;
  const tiles = [
    ['Battles', s.games], ['Wins', s.wins], ['Losses', s.losses], ['Accuracy', `${s.accuracy}%`],
    ['Ships sunk', s.shipsSunk], ['Ships lost', s.shipsLost], ['Best streak', s.bestStreak], ['Avg shots to win', s.avgShotsToWin ?? '—'],
  ];
  return (
    <div className="space-y-6 animate-fade-up">
      <div className="flex flex-wrap items-end gap-6">
        <div>
          <div className="label text-brass">Service record</div>
          <h1 className="stencil text-4xl text-ink mt-1">{p.user.username}</h1>
        </div>
        <div className="flex gap-8 ml-auto">
          <div><div className="label">Classic</div><div className="stencil text-3xl text-brass-light">{p.user.ratings.classic}</div></div>
          <div><div className="label">Tactical</div><div className="stencil text-3xl text-brass-light">{p.user.ratings.tactical}</div></div>
        </div>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {tiles.map(([k, v]) => (
          <div key={k as string} className="panel px-4 py-3">
            <div className="label">{k}</div>
            <div className="stencil text-2xl text-ink mt-1">{v}</div>
          </div>
        ))}
      </div>
      <div className="grid lg:grid-cols-[1fr_1.3fr] gap-6">
        <Panel title="Rating history" icon={<Icon.history size={16} />}>
          <div className="label mb-1">Classic</div>
          <Sparkline points={[1200, ...p.ratingHistory.filter((r) => r.pool === 'classic').map((r) => r.rating)]} />
          <div className="label mt-4 mb-1">Tactical</div>
          <Sparkline points={[1200, ...p.ratingHistory.filter((r) => r.pool === 'tactical').map((r) => r.rating)]} />
        </Panel>
        <Panel title="Commendations" icon={<Icon.medal size={16} />}>
          <div className="grid sm:grid-cols-2 gap-2">
            {p.achievements.map((a) => {
              const I = ICONS[a.icon] ?? Icon.star;
              const got = !!a.awardedAt;
              return (
                <div key={a.slug} className={`flex items-start gap-3 rounded-[4px] border px-3 py-2.5 ${got ? 'border-brass/60 bg-brass-soft' : 'border-line2 bg-abyss/30 opacity-55'}`}>
                  <span className={`mt-0.5 ${got ? 'text-brass-light' : 'text-muted'}`}><I size={20} /></span>
                  <div>
                    <div className={`font-semibold ${got ? 'text-ink' : 'text-ink2'}`}>{a.title}</div>
                    <div className="text-[13px] text-muted leading-snug">{a.description}</div>
                  </div>
                </div>
              );
            })}
          </div>
        </Panel>
      </div>
      {self && (
        <Panel title="Invite codes" icon={<Icon.link size={16} />} right={<button className="btn-steel !py-1 !px-3 !text-[13px]" onClick={() => api.createInvite().then(() => api.invites()).then((r) => setCodes(r.invites))}>New code</button>}>
          <p className="text-[14px] text-muted mb-3">Give a code to a friend so they can enlist with a full account (needed when open registration is off). To just play someone once, use “Invite a friend” in the wardroom.</p>
          <div className="flex flex-wrap gap-2">
            {codes.length === 0 && <span className="text-muted text-[14px]">No codes yet.</span>}
            {codes.map((c) => <span key={c.code} className={`font-mono px-3 py-1 rounded border ${c.used_by ? 'border-line2 text-muted line-through' : 'border-brass/60 text-brass-light'}`} title={c.used_by ? `Used by ${c.used_by}` : 'Unused'}>{c.code}</span>)}
          </div>
        </Panel>
      )}
    </div>
  );
}
