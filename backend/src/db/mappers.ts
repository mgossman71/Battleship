import type { Role } from '../auth/token.js';

export interface UserRow {
  id: number;
  username: string;
  email: string | null;
  password_hash: string;
  role: Role;
  is_guest: number;
  is_active: number;
  created_at: string;
  rating_classic: number;
  rating_tactical: number;
  games_played: number;
  wins: number;
  losses: number;
}

export interface User {
  id: number;
  username: string;
  role: Role;
  guest: boolean;
}

export function mapUser(r: UserRow): User {
  return { id: r.id, username: r.username, role: r.is_guest ? 'guest' : r.role, guest: !!r.is_guest };
}

export function toPublicUser(r: UserRow) {
  return {
    id: r.id,
    username: r.username,
    role: r.is_guest ? ('guest' as const) : r.role,
    guest: !!r.is_guest,
    ratings: { classic: r.rating_classic, tactical: r.rating_tactical },
    record: { gamesPlayed: r.games_played, wins: r.wins, losses: r.losses },
  };
}

export function toSelfUser(r: UserRow) {
  return { ...toPublicUser(r), email: r.email ?? undefined };
}

export function toAdminUser(r: UserRow) {
  return {
    id: r.id,
    username: r.username,
    email: r.email ?? '',
    role: r.role,
    isActive: !!r.is_active,
    createdAt: r.created_at,
    gamesPlayed: r.games_played,
    ratingClassic: r.rating_classic,
  };
}
