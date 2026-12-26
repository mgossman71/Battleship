import type { Mode, PublicUser, Placement, EntryView, AiLevel } from './types';

async function request<T>(url: string, opts: RequestInit = {}): Promise<T> {
  // Only label the body as JSON when there is one: an empty body with a JSON content type is
  // rejected by the server (this once made logout silently fail).
  const res = await fetch(url, {
    credentials: 'include',
    ...opts,
    headers: { ...(opts.body != null ? { 'Content-Type': 'application/json' } : {}), ...(opts.headers || {}) },
  });
  const text = await res.text();
  let data: any = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = null; }
  if (!res.ok) {
    const err: any = new Error(data?.error || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data as T;
}

export interface AdminUser { id: number; username: string; email: string; role: 'admin' | 'player'; isActive: boolean; createdAt: string; gamesPlayed: number; ratingClassic: number }
export interface GameSummary {
  id: number; mode: Mode; shotClock: number; rated: boolean; vsComputer: boolean; aiLevel: AiLevel | null; status: string;
  opponent: string; result: 'win' | 'loss' | 'abandoned' | null; endReason: string | null; createdAt: string; endedAt: string | null;
  shots: number | null; hits: number | null; ratingDelta: number | null;
}
export interface Achievement { slug: string; title: string; description: string; icon: string; awardedAt: string | null }
export interface Profile {
  user: PublicUser;
  stats: { games: number; wins: number; losses: number; shots: number; hits: number; accuracy: number; bestStreak: number; shipsSunk: number; shipsLost: number; avgShotsToWin: number | null };
  achievements: Achievement[];
  ratingHistory: { pool: string; rating: number; at: string }[];
}
export interface Replay {
  id: number; mode: Mode; viewer: 0 | 1 | null; winner: 0 | 1 | null; endReason: string; createdAt: number; endedAt: number;
  players: { name: string; ai: AiLevel | null; guest: boolean; fleet: Placement[]; shotsFired: number; hits: number; bestStreak: number }[];
  log: (Omit<EntryView, 'by'> & { by: 0 | 1 })[];
}
export interface ChatMessage { id: number; from: { id: number; username: string }; text: string; at: string }

export const api = {
  me: () => request<{ user: PublicUser }>('/api/auth/me'),
  registrationMode: () => request<{ openRegistration: boolean }>('/api/auth/registration-mode'),
  login: (username: string, password: string) => request<{ user: PublicUser }>('/api/auth/login', { method: 'POST', body: JSON.stringify({ username, password }) }),
  register: (username: string, email: string, password: string, inviteCode?: string) =>
    request<{ user: PublicUser }>('/api/auth/register', { method: 'POST', body: JSON.stringify({ username, email, password, inviteCode }) }),
  logout: () => request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),
  setupStatus: () => request<{ needsSetup: boolean }>('/api/setup/status'),
  setup: (username: string, email: string, password: string) => request<{ user: PublicUser }>('/api/setup', { method: 'POST', body: JSON.stringify({ username, email, password }) }),

  leaderboard: (pool: 'classic' | 'tactical') => request<{ pool: string; leaderboard: (PublicUser & { accuracy: number })[] }>(`/api/users/leaderboard?pool=${pool}`),
  profile: (id: number | 'me') => request<Profile>(`/api/users/${id}/profile`),
  games: () => request<{ games: GameSummary[]; active: number[] }>('/api/games'),
  replay: (id: number) => request<Replay>(`/api/games/${id}/replay`),
  wardroom: () => request<{ messages: ChatMessage[] }>('/api/chat/wardroom'),

  createInvite: () => request<{ code: string }>('/api/invites', { method: 'POST', body: '{}' }),
  invites: () => request<{ invites: { code: string; created_at: string; used_by: string | null }[] }>('/api/invites'),
  createGuestInvite: (mode: Mode, shotClock: number) => request<{ token: string }>('/api/guest-invites', { method: 'POST', body: JSON.stringify({ mode, shotClock }) }),
  guestInvite: (token: string) => request<{ host: string; mode: Mode; shotClock: number; used: boolean; gameId: number | null }>(`/api/guest-invites/${token}`),
  acceptGuestInvite: (token: string, callsign?: string) =>
    request<{ gameId: number; user: PublicUser | null }>(`/api/guest-invites/${token}/accept`, { method: 'POST', body: JSON.stringify({ callsign }) }),

  adminUsers: () => request<{ users: AdminUser[] }>('/api/admin/users'),
  adminCreateUser: (body: { username: string; email: string; password: string; role: 'admin' | 'player' }) =>
    request<{ user: AdminUser }>('/api/admin/users', { method: 'POST', body: JSON.stringify(body) }),
  adminUpdateUser: (id: number, body: Partial<{ username: string; email: string; role: 'admin' | 'player'; isActive: boolean; password: string }>) =>
    request<{ user: AdminUser }>(`/api/admin/users/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  adminDeleteUser: (id: number) => request<{ ok: boolean }>(`/api/admin/users/${id}`, { method: 'DELETE' }),
};
