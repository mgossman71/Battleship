import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, type GameSummary } from '../lib/api';
import { Panel } from '../components/Panel';
import { MODE_LABEL } from '../lib/grid';
import { Icon } from '../components/icons';

export function History() {
  const [games, setGames] = useState<GameSummary[] | null>(null);
  useEffect(() => { api.games().then((r) => setGames(r.games)).catch(() => setGames([])); }, []);
  return (
    <div className="space-y-5 animate-fade-up">
      <div>
        <div className="label text-brass">Ship's logbook</div>
        <h1 className="stencil text-3xl text-ink mt-1">Engagements</h1>
      </div>
      <Panel bodyClass="p-0">
        {games === null && <div className="p-5 teletype text-muted">Opening the log…</div>}
        {games?.length === 0 && <div className="p-5 text-muted">No engagements yet. Head to the wardroom and set sail.</div>}
        <div className="divide-y divide-line/60">
          {games?.map((g) => {
            const acc = g.shots ? Math.round(((g.hits ?? 0) / g.shots) * 100) : null;
            const finished = g.status === 'finished';
            return (
              <Link key={g.id} to={finished ? `/history/${g.id}` : `/game/${g.id}`} className="flex flex-wrap items-center gap-x-5 gap-y-1 px-5 py-3.5 hover:bg-white/[0.03]">
                <span className={`stencil w-20 ${g.result === 'win' ? 'text-win' : g.result === 'loss' ? 'text-signal' : g.result === 'abandoned' ? 'text-muted' : 'text-brass-light'}`}>{g.result === 'win' ? 'Victory' : g.result === 'loss' ? 'Defeat' : g.result === 'abandoned' ? 'Adrift' : 'Active'}</span>
                <span className="text-ink font-semibold min-w-[160px]">vs {g.opponent}</span>
                <span className="text-[14px] text-muted uppercase tracking-wider">{MODE_LABEL[g.mode]}{g.rated ? ' · rated' : ''}</span>
                {acc !== null && <span className="font-mono text-[14px] text-ink2">{g.shots} shots · {acc}%</span>}
                {g.ratingDelta !== null && <span className={`font-mono text-[14px] ${g.ratingDelta >= 0 ? 'text-win' : 'text-signal'}`}>{g.ratingDelta >= 0 ? '+' : ''}{g.ratingDelta}</span>}
                <span className="ml-auto text-[13px] text-muted">{new Date((g.endedAt ?? g.createdAt).replace(' ', 'T') + 'Z').toLocaleDateString()}</span>
                <span className="text-brass-light">{finished ? <Icon.film size={16} /> : <Icon.next size={16} />}</span>
              </Link>
            );
          })}
        </div>
      </Panel>
    </div>
  );
}
