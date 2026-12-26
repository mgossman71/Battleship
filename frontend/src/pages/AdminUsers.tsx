import { useEffect, useState, type FormEvent } from 'react';
import { Navigate } from 'react-router-dom';
import { api, type AdminUser } from '../lib/api';
import { useAuth } from '../store/auth';
import { useApp } from '../store/app';
import { Panel } from '../components/Panel';
import { Icon } from '../components/icons';

/** User management for admins: add, promote/demote, reset password, deactivate, delete. */
export function AdminUsers() {
  const me = useAuth((s) => s.user);
  const toast = useApp((s) => s.pushToast);
  const [users, setUsers] = useState<AdminUser[] | null>(null);
  const [form, setForm] = useState({ username: '', email: '', password: '', role: 'player' as 'admin' | 'player' });
  const [error, setError] = useState<string | null>(null);
  const [resetFor, setResetFor] = useState<AdminUser | null>(null);
  const [newPass, setNewPass] = useState('');

  const load = () => api.adminUsers().then((r) => setUsers(r.users)).catch((e) => setError(e.message));
  useEffect(() => { load(); }, []);
  if (me?.role !== 'admin') return <Navigate to="/lobby" replace />;

  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    try {
      await fn();
      if (ok) toast({ title: ok, kind: 'success' });
      load();
    } catch (e: any) {
      toast({ title: 'Not done', message: e.message, kind: 'error' });
    }
  };

  const create = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await api.adminCreateUser(form);
      setForm({ username: '', email: '', password: '', role: 'player' });
      toast({ title: 'Captain added', kind: 'success' });
      load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  return (
    <div className="space-y-6 animate-fade-up">
      <div>
        <div className="label text-brass">Admiralty</div>
        <h1 className="stencil text-3xl text-ink mt-1">Personnel</h1>
      </div>
      <Panel title="Add a captain" icon={<Icon.user size={16} />}>
        <form onSubmit={create} className="grid sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_auto_auto] gap-3 items-end">
          <input className="input" placeholder="Username" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} />
          <input className="input" placeholder="Email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          <input className="input" placeholder="Password (8+)" type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
          <select className="input !w-auto" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as any })}>
            <option value="player">Player</option>
            <option value="admin">Admin</option>
          </select>
          <button className="btn-brass">Add</button>
        </form>
        {error && <div className="text-signal text-[14px] mt-3">{error}</div>}
      </Panel>
      <Panel bodyClass="p-0">
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="label border-b border-line">
                <th className="px-5 py-3">Captain</th><th className="py-3 hidden md:table-cell">Email</th><th className="py-3">Role</th>
                <th className="py-3 hidden sm:table-cell text-right">Battles</th><th className="py-3 pr-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {users?.map((u) => {
                const self = u.id === me.id;
                return (
                  <tr key={u.id} className={`border-b border-line/50 ${u.isActive ? '' : 'opacity-50'}`}>
                    <td className="px-5 py-3"><span className="text-ink font-semibold">{u.username}</span>{!u.isActive && <span className="ml-2 text-[12px] text-signal uppercase">inactive</span>}</td>
                    <td className="py-3 hidden md:table-cell text-ink2">{u.email}</td>
                    <td className="py-3">
                      <select className="input !w-auto !py-1 !text-[14px]" value={u.role} disabled={self} onChange={(e) => run(() => api.adminUpdateUser(u.id, { role: e.target.value as any }), 'Role updated')}>
                        <option value="player">Player</option>
                        <option value="admin">Admin</option>
                      </select>
                    </td>
                    <td className="py-3 hidden sm:table-cell text-right font-mono text-ink2">{u.gamesPlayed}</td>
                    <td className="py-3 pr-5">
                      <div className="flex justify-end gap-1.5 flex-wrap">
                        <button className="btn-ghost !py-1 !px-2 !text-[13px]" onClick={() => { setResetFor(u); setNewPass(''); }}>Password</button>
                        {!self && <button className="btn-ghost !py-1 !px-2 !text-[13px]" onClick={() => run(() => api.adminUpdateUser(u.id, { isActive: !u.isActive }), u.isActive ? 'Deactivated' : 'Reactivated')}>{u.isActive ? 'Deactivate' : 'Reactivate'}</button>}
                        {!self && <button className="btn-ghost !py-1 !px-2 !text-[13px] text-signal" onClick={() => { if (confirm(`Delete ${u.username}?`)) run(() => api.adminDeleteUser(u.id), 'Deleted'); }}>Delete</button>}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Panel>
      {resetFor && (
        <div className="fixed inset-0 z-[75] bg-black/60 flex items-center justify-center p-4" onClick={() => setResetFor(null)}>
          <form className="panel w-full max-w-sm p-6 space-y-4" onClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); run(() => api.adminUpdateUser(resetFor.id, { password: newPass }), 'Password changed').then(() => setResetFor(null)); }}>
            <div className="panel-title">New password for {resetFor.username}</div>
            <input className="input" type="password" autoFocus value={newPass} onChange={(e) => setNewPass(e.target.value)} placeholder="At least 8 characters" />
            <div className="flex gap-2"><button className="btn-brass flex-1" disabled={newPass.length < 8}>Set password</button><button type="button" className="btn-steel" onClick={() => setResetFor(null)}>Cancel</button></div>
          </form>
        </div>
      )}
    </div>
  );
}
