import type { Server, Socket } from 'socket.io';
import jwt from 'jsonwebtoken';
import { randomUUID } from 'node:crypto';
import { getDb } from '../db/client.js';
import { verifyToken } from '../auth/token.js';
import { config } from '../config.js';
import { MODES, type Mode } from '../game/rules.js';
import { AI_LEVELS, type AiLevel } from '../game/match.js';
import { saveMessage, WARDROOM, MAX_LEN } from '../services/chat.js';
import {
  setEmitter, createGame, computerPlayer, actPlace, actFire, actPower, actResign, actRematch, viewForUser, opponentOf,
  activeGamesFor,
} from '../services/games.js';

interface Sess { userId: number; username: string; role: string; guest: boolean; token: string }
type Ack = (r: any) => void;
type Log = { info: (obj: object, msg?: string) => void };

// Presence: userId -> (socketId -> is that tab in active use?)
const online = new Map<number, Map<string, boolean>>();
let ioRef: Server | null = null;
let log: Log = { info: () => {} };

/** Pending lobby challenges (in memory; they only matter while both players are online). */
interface Challenge { id: string; fromId: number; fromName: string; toId: number; mode: Mode; shotClock: number; rated: boolean; at: number }
const challenges = new Map<string, Challenge>();

export function disconnectSession(token: string | null | undefined) {
  if (!token || !ioRef) return;
  for (const s of ioRef.of('/').sockets.values()) if ((s.data as Sess).token === token) s.disconnect(true);
}

export function disconnectUser(userId: number) {
  if (!ioRef) return;
  for (const s of ioRef.of('/').sockets.values()) if ((s.data as Sess).userId === userId) s.disconnect(true);
}

export function notifyAccountChanged(userId: number) {
  ioRef?.to(`user:${userId}`).emit('account:updated');
}

export function emitToUser(userId: number, event: string, payload: unknown) {
  ioRef?.to(`user:${userId}`).emit(event, payload);
}

export function isConnected(userId: number) {
  return online.has(userId);
}

// Chat flood control.
const RATE_MAX = 8;
const RATE_WINDOW_MS = 10_000;
const sentAt = new Map<number, number[]>();
function allowChat(userId: number): boolean {
  const now = Date.now();
  const recent = (sentAt.get(userId) ?? []).filter((t) => now - t < RATE_WINDOW_MS);
  if (recent.length >= RATE_MAX) { sentAt.set(userId, recent); return false; }
  recent.push(now);
  sentAt.set(userId, recent);
  return true;
}

const MAX_TIMEOUT = 2 ** 31 - 1;
function scheduleExpiry(socket: Socket, token: string) {
  const exp = (jwt.decode(token) as { exp?: number } | null)?.exp;
  if (!exp) return;
  const arm = () => {
    const ms = exp * 1000 - Date.now();
    if (ms <= 0) { socket.disconnect(true); return; }
    const t = setTimeout(arm, Math.min(ms, MAX_TIMEOUT));
    socket.once('disconnect', () => clearTimeout(t));
  };
  arm();
}

function activeIds(): number[] {
  return [...online.entries()].filter(([, tabs]) => [...tabs.values()].some(Boolean)).map(([id]) => id);
}

function presenceList() {
  const ids = activeIds();
  if (!ids.length) return [];
  const rows = getDb()
    .prepare(`SELECT id, username, rating_classic, rating_tactical FROM users WHERE is_guest = 0 AND id IN (${ids.map(() => '?').join(',')}) ORDER BY username COLLATE NOCASE`)
    .all(...ids) as { id: number; username: string; rating_classic: number; rating_tactical: number }[];
  return rows.map((r) => ({ id: r.id, username: r.username, ratings: { classic: r.rating_classic, tactical: r.rating_tactical } }));
}

let lastPresence = '';
function pushPresence(target?: string) {
  if (!ioRef) return;
  const list = presenceList();
  const key = list.map((u) => u.id).join(',');
  if (!target && key === lastPresence) return;
  if (!target) {
    lastPresence = key;
    log.info({ online: list.map((u) => u.username) }, 'presence changed');
  }
  ioRef.to(target ?? 'lobby').emit('presence', { users: list });
}

const cleanMode = (m: unknown): Mode => (MODES.includes(m as Mode) ? (m as Mode) : 'classic');
const cleanClock = (c: unknown): number => ([0, 30, 60].includes(Number(c)) ? Number(c) : 0);
const cleanLevel = (l: unknown): AiLevel => (AI_LEVELS.includes(l as AiLevel) ? (l as AiLevel) : 'lieutenant');

export function initSocket(io: Server, logger?: Log) {
  ioRef = io;
  if (logger) log = logger;
  setEmitter({ toUser: emitToUser });

  io.use((socket, next) => {
    const cookieToken = socket.handshake.headers.cookie
      ?.split(';').map((c) => c.trim()).find((c) => c.startsWith(config.cookieName + '='))?.split('=')[1];
    const token = cookieToken ? decodeURIComponent(cookieToken) : undefined;
    const payload = token ? verifyToken(token) : null;
    if (!payload) return next(new Error('unauthorized'));
    const u = getDb().prepare('SELECT id, username, role, is_guest FROM users WHERE id = ? AND is_active = 1').get(payload.uid) as
      | { id: number; username: string; role: string; is_guest: number } | undefined;
    if (!u) return next(new Error('unauthorized'));
    Object.assign(socket.data as Sess, { userId: u.id, username: u.username, role: u.role, guest: !!u.is_guest, token: token! });
    next();
  });

  io.on('connection', (socket: Socket) => {
    const sess = socket.data as Sess;
    const me = sess.userId;
    if (!sess.guest) {
      if (!online.has(me)) online.set(me, new Map());
      online.get(me)!.set(socket.id, false);
      socket.join('lobby');
    }
    socket.join(`user:${me}`);
    scheduleExpiry(socket, sess.token);
    socket.emit('session', { userId: me, username: sess.username });
    pushPresence(socket.id);
    // Tell the opponents of my live battles that I'm back.
    for (const g of activeGamesFor(me)) {
      const op = opponentOf(g.id, me);
      if (op) emitToUser(op, 'game:opponent', { gameId: g.id, online: true });
    }

    socket.on('presence:state', (payload: { active?: boolean }) => {
      const tabs = online.get(me);
      if (!tabs || !tabs.has(socket.id)) return;
      const active = !!payload?.active;
      if (tabs.get(socket.id) === active) return;
      tabs.set(socket.id, active);
      pushPresence();
    });

    // ---------- Lobby challenges ----------
    socket.on('challenge:send', (p: { to?: number; mode?: Mode; shotClock?: number; rated?: boolean }, ack?: Ack) => {
      if (sess.guest) return ack?.({ ok: false, error: 'Guests cannot send challenges.' });
      const to = Number(p?.to);
      if (!to || to === me) return ack?.({ ok: false, error: 'Pick an opponent.' });
      if (!online.has(to)) return ack?.({ ok: false, error: 'That captain is no longer online.' });
      const c: Challenge = { id: randomUUID(), fromId: me, fromName: sess.username, toId: to, mode: cleanMode(p?.mode), shotClock: cleanClock(p?.shotClock), rated: p?.rated !== false, at: Date.now() };
      challenges.set(c.id, c);
      setTimeout(() => {
        if (challenges.delete(c.id)) emitToUser(c.fromId, 'challenge:expired', { id: c.id });
      }, 90_000);
      emitToUser(to, 'challenge', { id: c.id, from: { id: me, username: sess.username }, mode: c.mode, shotClock: c.shotClock, rated: c.rated });
      ack?.({ ok: true, id: c.id });
    });

    socket.on('challenge:cancel', (p: { id?: string }) => {
      const c = challenges.get(String(p?.id));
      if (!c || c.fromId !== me) return;
      challenges.delete(c.id);
      emitToUser(c.toId, 'challenge:cancelled', { id: c.id });
    });

    socket.on('challenge:respond', (p: { id?: string; accept?: boolean }, ack?: Ack) => {
      const c = challenges.get(String(p?.id));
      if (!c || c.toId !== me) return ack?.({ ok: false, error: 'That challenge has expired.' });
      challenges.delete(c.id);
      if (!p?.accept) {
        emitToUser(c.fromId, 'challenge:declined', { id: c.id, by: sess.username });
        return ack?.({ ok: true });
      }
      const m = createGame({
        mode: c.mode, shotClock: c.shotClock, rated: c.rated,
        p0: { userId: c.fromId, name: c.fromName }, p1: { userId: me, name: sess.username },
        firstTurn: Math.random() < 0.5 ? 0 : 1,
      });
      emitToUser(c.fromId, 'game:start', { gameId: m.id });
      emitToUser(me, 'game:start', { gameId: m.id });
      ack?.({ ok: true, gameId: m.id });
    });

    socket.on('game:vsComputer', (p: { level?: AiLevel; mode?: Mode; shotClock?: number }, ack?: Ack) => {
      const m = createGame({
        mode: cleanMode(p?.mode), shotClock: cleanClock(p?.shotClock), rated: false,
        p0: { userId: me, name: sess.username, guest: sess.guest }, p1: computerPlayer(cleanLevel(p?.level)),
        firstTurn: 0,
      });
      ack?.({ ok: true, gameId: m.id });
    });

    // ---------- Battle ----------
    socket.on('game:join', (p: { gameId?: number }, ack?: Ack) => {
      const view = viewForUser(Number(p?.gameId), me);
      if (!view) return ack?.({ ok: false, error: 'Battle not found.' });
      const op = view.opponent.userId;
      ack?.({ ok: true, state: view, opponentOnline: op ? isConnected(op) || !!io.sockets.adapter.rooms.get(`user:${op}`)?.size : true });
    });

    socket.on('game:place', (p: { gameId?: number; fleet?: unknown }, ack?: Ack) => ack?.(actPlace(Number(p?.gameId), me, p?.fleet)));
    socket.on('game:fire', (p: { gameId?: number; cells?: { x: number; y: number }[] }, ack?: Ack) =>
      ack?.(actFire(Number(p?.gameId), me, Array.isArray(p?.cells) ? p.cells.slice(0, 10) : [])));
    socket.on('game:power', (p: { gameId?: number; kind?: string; x?: number; y?: number; axis?: 'row' | 'col'; index?: number }, ack?: Ack) =>
      ack?.(actPower(Number(p?.gameId), me, p?.kind as any, p ?? {})));
    socket.on('game:resign', (p: { gameId?: number }, ack?: Ack) => ack?.(actResign(Number(p?.gameId), me)));
    socket.on('game:rematch', (p: { gameId?: number }, ack?: Ack) => {
      const r = actRematch(Number(p?.gameId), me);
      if (!r.ok) return ack?.(r);
      ack?.({ ok: true, gameId: r.started?.id ?? null, waiting: !!r.waiting });
    });

    socket.on('game:chat', (p: { gameId?: number; text?: string }) => {
      const gameId = Number(p?.gameId);
      const text = String(p?.text ?? '').trim().slice(0, 300);
      if (!text || !viewForUser(gameId, me) || !allowChat(me)) return;
      const msg = { gameId, from: me, name: sess.username, text, at: Date.now() };
      emitToUser(me, 'game:chat', msg);
      const op = opponentOf(gameId, me);
      if (op) emitToUser(op, 'game:chat', msg);
    });

    // ---------- Wardroom radio (lobby chat) ----------
    socket.on('chat:send', (p: { text?: string }, ack?: Ack) => {
      if (sess.guest) return ack?.({ ok: false, error: 'Guests cannot use the wardroom radio.' });
      const text = String(p?.text ?? '').replace(/\s+$/u, '').slice(0, MAX_LEN);
      if (!text.trim()) return ack?.({ ok: false, error: 'Message is empty.' });
      if (!allowChat(me)) return ack?.({ ok: false, error: 'Too many messages. Wait a moment.' });
      const msg = saveMessage(WARDROOM, me, text);
      io.to('lobby').emit('chat:message', msg);
      ack?.({ ok: true });
    });

    socket.on('disconnect', () => {
      const tabs = online.get(me);
      if (tabs) {
        tabs.delete(socket.id);
        if (tabs.size === 0) online.delete(me);
      }
      pushPresence();
      if (!io.sockets.adapter.rooms.get(`user:${me}`)?.size) {
        for (const g of activeGamesFor(me)) {
          const op = opponentOf(g.id, me);
          if (op) emitToUser(op, 'game:opponent', { gameId: g.id, online: false });
        }
        // Withdraw their pending challenges.
        for (const c of [...challenges.values()]) if (c.fromId === me) { challenges.delete(c.id); emitToUser(c.toId, 'challenge:cancelled', { id: c.id }); }
      }
    });
  });
}
