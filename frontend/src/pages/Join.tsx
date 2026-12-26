import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuth } from '../store/auth';
import { MODE_LABEL, MODE_BLURB } from '../lib/grid';
import { AuthFrame, Field, FormError } from './AuthFrame';

/** Guest invite link: pick a callsign and go straight into the battle. */
export function Join() {
  const { token = '' } = useParams();
  const navigate = useNavigate();
  const user = useAuth((s) => s.user);
  const status = useAuth((s) => s.status);
  const adopt = useAuth((s) => s.adopt);
  const [info, setInfo] = useState<{ host: string; mode: string; shotClock: number; used: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [callsign, setCallsign] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.guestInvite(token).then(setInfo).catch((e) => setError(e.message));
  }, [token]);

  const accept = async (e?: FormEvent) => {
    e?.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await api.acceptGuestInvite(token, callsign || undefined);
      if (r.user) adopt(r.user);
      navigate(`/game/${r.gameId}`, { replace: true });
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const member = status === 'authed' && user && !user.guest;
  return (
    <AuthFrame>
      {!info && !error && <div className="teletype text-center">Decoding signal…</div>}
      {info && (
        <div className="space-y-4">
          <div className="label text-brass">Sealed orders</div>
          <div className="stencil text-2xl text-ink leading-snug">Captain {info.host} invites you to battle</div>
          <div className="teletype text-ink2">
            {MODE_LABEL[info.mode]} · {info.shotClock ? `${info.shotClock}s shot clock` : 'no shot clock'}
            <div className="text-muted text-[13px]">{MODE_BLURB[info.mode]}</div>
          </div>
          {info.used && !user && <FormError error="This invitation has already been used. Ask your host for a new link." />}
          {member ? (
            <>
              <FormError error={error} />
              <button className="btn-brass w-full !py-2.5" disabled={busy} onClick={() => accept()}>Accept as {user!.username}</button>
            </>
          ) : (
            <form onSubmit={accept} className="space-y-4">
              <Field label="Your callsign">
                <input className="input" value={callsign} onChange={(e) => setCallsign(e.target.value)} placeholder="e.g. Maverick" maxLength={20} autoFocus />
              </Field>
              <FormError error={error} />
              <button className="btn-brass w-full !py-2.5" disabled={busy || (!user && callsign.trim().length < 2)}>{busy ? 'Boarding…' : 'Take command'}</button>
              <p className="text-[13px] text-muted">No account needed. Guest battles are unrated.</p>
            </form>
          )}
        </div>
      )}
      {!info && error && <FormError error={error} />}
    </AuthFrame>
  );
}
