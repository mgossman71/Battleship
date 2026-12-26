import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuth } from '../store/auth';
import { AuthFrame, Field, FormError } from './AuthFrame';

/** First run: create the first admin account. Only works while the database has no users. */
export function Setup() {
  const setup = useAuth((s) => s.setup);
  const navigate = useNavigate();
  const [f, setF] = useState({ username: '', email: '', password: '', confirm: '' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.setupStatus().then((s) => !s.needsSetup && navigate('/login', { replace: true })).catch(() => {});
  }, []);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (f.password !== f.confirm) return setError('Passwords do not match.');
    if (f.password.length < 8) return setError('Use at least 8 characters for the admin password.');
    setBusy(true);
    setError(null);
    try {
      await setup(f.username, f.email, f.password);
      navigate('/lobby', { replace: true });
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });

  return (
    <AuthFrame subtitle="Commissioning a new command. Create the admiral's account.">
      <form onSubmit={submit} className="space-y-4">
        <div className="panel-title mb-1">First-time setup</div>
        <Field label="Admin username"><input className="input" value={f.username} onChange={set('username')} autoFocus /></Field>
        <Field label="Email"><input className="input" type="email" value={f.email} onChange={set('email')} /></Field>
        <Field label="Password"><input className="input" type="password" value={f.password} onChange={set('password')} /></Field>
        <Field label="Confirm password"><input className="input" type="password" value={f.confirm} onChange={set('confirm')} /></Field>
        <FormError error={error} />
        <button className="btn-brass w-full !py-2.5" disabled={busy}>{busy ? 'Commissioning…' : 'Commission command'}</button>
      </form>
    </AuthFrame>
  );
}
