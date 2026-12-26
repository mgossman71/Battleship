import { useEffect, useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuth } from '../store/auth';
import { AuthFrame, Field, FormError } from './AuthFrame';

export function Login() {
  const login = useAuth((s) => s.login);
  const status = useAuth((s) => s.status);
  const navigate = useNavigate();
  const location = useLocation();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [openReg, setOpenReg] = useState(false);

  useEffect(() => {
    api.setupStatus().then((s) => s.needsSetup && navigate('/setup', { replace: true })).catch(() => {});
    api.registrationMode().then((r) => setOpenReg(r.openRegistration)).catch(() => {});
  }, []);

  if (status === 'authed') return <Navigate to={(location.state as any)?.from ?? '/lobby'} replace />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login(username, password);
    } catch (err: any) {
      setError(err.status === 401 ? 'Wrong callsign or password.' : err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthFrame subtitle="Report to the plotting room, Captain.">
      <form onSubmit={submit} className="space-y-4">
        <div className="panel-title mb-1">Sign in</div>
        <Field label="Username"><input className="input" autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} autoFocus /></Field>
        <Field label="Password"><input className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
        <FormError error={error} />
        <button className="btn-brass w-full !py-2.5" disabled={busy || !username || !password}>{busy ? 'Signing in…' : 'Come aboard'}</button>
        <div className="text-center text-[15px] text-muted">
          New here? <Link to="/register" className="text-brass-light hover:underline">{openReg ? 'Enlist' : 'Enlist with an invite code'}</Link>
        </div>
      </form>
    </AuthFrame>
  );
}

export function Register() {
  const register = useAuth((s) => s.register);
  const status = useAuth((s) => s.status);
  const [f, setF] = useState({ username: '', email: '', password: '', invite: '' });
  const [openReg, setOpenReg] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { api.registrationMode().then((r) => setOpenReg(r.openRegistration)).catch(() => {}); }, []);
  if (status === 'authed') return <Navigate to="/lobby" replace />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await register(f.username, f.email, f.password, f.invite || undefined);
    } catch (err: any) {
      setError(err.message === 'invalid input' ? 'Check the form: usernames use letters, numbers, . _ - and passwords need 6+ characters.' : err.message);
    } finally {
      setBusy(false);
    }
  };
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });

  return (
    <AuthFrame subtitle="Enlist in the fleet.">
      <form onSubmit={submit} className="space-y-4">
        <div className="panel-title mb-1">Enlist</div>
        <Field label="Username"><input className="input" value={f.username} onChange={set('username')} autoFocus /></Field>
        <Field label="Email"><input className="input" type="email" value={f.email} onChange={set('email')} /></Field>
        <Field label="Password"><input className="input" type="password" value={f.password} onChange={set('password')} /></Field>
        {!openReg && <Field label="Invite code"><input className="input font-mono uppercase" value={f.invite} onChange={set('invite')} placeholder="From a captain's service record" /></Field>}
        <FormError error={error} />
        <button className="btn-brass w-full !py-2.5" disabled={busy}>{busy ? 'Enlisting…' : 'Enlist'}</button>
        <div className="text-center text-[15px] text-muted">Already serving? <Link to="/login" className="text-brass-light hover:underline">Sign in</Link></div>
      </form>
    </AuthFrame>
  );
}
