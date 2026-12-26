import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import type { PublicUser } from '../lib/types';
import { Panel } from '../components/Panel';
import { Icon } from '../components/icons';
import { useAuth } from '../store/auth';

export function Ranks() {
  const [pool, setPool] = useState<'classic' | 'tactical'>('classic');
  const [rows, setRows] = useState<(PublicUser & { accuracy: number })[] | null>(null);
  const me = useAuth((s) => s.user?.id);
  useEffect(() => { setRows(null); api.leaderboard(pool).then((r) => setRows(r.leaderboard)).catch(() => setRows([])); }, [pool]);
  return (
    <div className="space-y-5 animate-fade-up">
      <div>
        <div className="label text-brass">Fleet rankings</div>
        <h1 className="stencil text-3xl text-ink mt-1">Order of battle</h1>
      </div>
      <div className="flex gap-2">
        <button className={`chip ${pool === 'classic' ? 'chip-on' : ''}`} onClick={() => setPool('classic')}>Classic</button>
        <button className={`chip ${pool === 'tactical' ? 'chip-on' : ''}`} onClick={() => setPool('tactical')}>Tactical (Salvo & Power-ups)</button>
      </div>
      <Panel bodyClass="p-0">
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="label border-b border-line">
                <th className="px-5 py-3 w-16">Rank</th><th className="py-3">Captain</th><th className="py-3 text-right">Rating</th>
                <th className="py-3 text-right hidden sm:table-cell">W–L</th><th className="py-3 text-right pr-5 hidden sm:table-cell">Accuracy</th>
              </tr>
            </thead>
            <tbody>
              {rows === null && <tr><td colSpan={5} className="px-5 py-6 teletype text-muted">Receiving…</td></tr>}
              {rows?.length === 0 && <tr><td colSpan={5} className="px-5 py-6 text-muted">No captains yet.</td></tr>}
              {rows?.map((u, i) => (
                <tr key={u.id} className={`border-b border-line/50 ${u.id === me ? 'bg-brass-soft/60' : 'hover:bg-white/[0.02]'}`}>
                  <td className="px-5 py-3 stencil text-lg text-muted">
                    {i < 3 ? <Icon.medal size={22} className={['text-brass-light', 'text-ink2', 'text-[#b87333]'][i]} /> : i + 1}
                  </td>
                  <td className="py-3"><Link to={`/profile/${u.id}`} className="text-ink font-semibold hover:text-brass-light">{u.username}</Link></td>
                  <td className="py-3 text-right stencil text-xl text-brass-light">{pool === 'classic' ? u.ratings.classic : u.ratings.tactical}</td>
                  <td className="py-3 text-right font-mono text-ink2 hidden sm:table-cell">{u.record.wins}–{u.record.losses}</td>
                  <td className="py-3 text-right pr-5 font-mono text-ink2 hidden sm:table-cell">{u.accuracy}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}
