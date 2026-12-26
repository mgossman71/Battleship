import { useState } from 'react';
import { useApp } from '../store/app';
import { request } from '../lib/socket';
import { getSocket } from '../lib/socket';
import { MODE_LABEL, MODE_BLURB } from '../lib/grid';
import { Icon } from './icons';

/** Incoming challenges (accept / decline) and the "waiting for an answer" card for outgoing ones. */
export function ChallengeModal() {
  const incoming = useApp((s) => s.incoming);
  const outgoing = useApp((s) => s.outgoing);
  const remove = useApp((s) => s.removeIncoming);
  const setOutgoing = useApp((s) => s.setOutgoing);
  const toast = useApp((s) => s.pushToast);
  const [busy, setBusy] = useState(false);
  const c = incoming[0];

  const respond = async (accept: boolean) => {
    if (!c) return;
    setBusy(true);
    const r = await request('challenge:respond', { id: c.id, accept });
    setBusy(false);
    remove(c.id);
    if (!r.ok) toast({ title: 'Challenge', message: r.error, kind: 'error' });
  };

  if (c) {
    return (
      <div className="fixed inset-0 z-[75] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
        <div className="panel w-full max-w-md p-6 animate-pop-in">
          <div className="label text-brass mb-2 flex items-center gap-2"><Icon.radar size={14} /> Incoming signal</div>
          <div className="stencil text-2xl text-ink">{c.from.username} challenges you</div>
          <div className="mt-3 teletype">
            {MODE_LABEL[c.mode]} battle · {c.shotClock ? `${c.shotClock}s shot clock` : 'no shot clock'} · {c.rated ? 'rated' : 'unrated'}
            <div className="text-muted text-[13px] mt-1">{MODE_BLURB[c.mode]}</div>
          </div>
          <div className="mt-6 flex gap-3">
            <button disabled={busy} className="btn-brass flex-1" onClick={() => respond(true)}>Accept · Battle stations</button>
            <button disabled={busy} className="btn-steel" onClick={() => respond(false)}>Decline</button>
          </div>
          {incoming.length > 1 && <div className="text-[13px] text-muted mt-3">+{incoming.length - 1} more waiting</div>}
        </div>
      </div>
    );
  }

  if (outgoing) {
    return (
      <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[75] panel px-5 py-3 flex items-center gap-4 animate-fade-up">
        <span className="relative w-8 h-8 rounded-full radar-glass overflow-hidden shrink-0"><span className="radar-sweep" /></span>
        <div>
          <div className="text-ink font-semibold">Waiting for {outgoing.to.username}…</div>
          <div className="text-[13px] text-muted">{MODE_LABEL[outgoing.mode]} · {outgoing.shotClock ? `${outgoing.shotClock}s clock` : 'no clock'}</div>
        </div>
        <button className="btn-ghost" onClick={() => { getSocket()?.emit('challenge:cancel', { id: outgoing.id }); setOutgoing(null); }}>Cancel</button>
      </div>
    );
  }
  return null;
}
