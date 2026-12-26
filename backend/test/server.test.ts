/**
 * End-to-end: boots the real server on a temp database, then drives it over HTTP and
 * Socket.IO the way the browser does. Also records every socket payload each player
 * receives and checks the opponent's secret fleet never appears in them.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { io as ioc, type Socket } from 'socket.io-client';

const PORT = 18000 + Math.floor(Math.random() * 1000);
const BASE = `http://127.0.0.1:${PORT}`;
let proc: ChildProcess;
let dir: string;

async function waitUp() {
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(`${BASE}/health`)).ok) return; } catch {}
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('server did not start');
}

async function req(method: string, url: string, body?: unknown, cookie?: string) {
  const res = await fetch(BASE + url, {
    method,
    headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const setCookie = res.headers.get('set-cookie');
  const data = await res.json().catch(() => null);
  return { status: res.status, data, cookie: setCookie ? setCookie.split(';')[0] : undefined };
}

function connect(cookie: string): Promise<Socket & { inbox: { ev: string; data: any }[] }> {
  return new Promise((resolve, reject) => {
    const s = ioc(BASE, { path: '/socket.io', transports: ['websocket'], extraHeaders: { cookie } }) as any;
    s.inbox = [];
    s.onAny((ev: string, data: any) => s.inbox.push({ ev, data }));
    s.on('connect', () => resolve(s));
    s.on('connect_error', reject);
  });
}

const emit = (s: Socket, ev: string, payload: unknown) => new Promise<any>((r) => s.emit(ev, payload, r));
const waitFor = async (s: any, ev: string, pred: (d: any) => boolean = () => true, ms = 8000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const hit = s.inbox.find((m: any) => m.ev === ev && pred(m.data));
    if (hit) return hit.data;
    await new Promise((r) => setTimeout(r, 30));
  }
  throw new Error(`timeout waiting for ${ev}`);
};

const FLEET_A = [
  { type: 'carrier', x: 0, y: 0, dir: 'h' }, { type: 'battleship', x: 0, y: 2, dir: 'h' }, { type: 'cruiser', x: 0, y: 4, dir: 'h' },
  { type: 'submarine', x: 0, y: 6, dir: 'h' }, { type: 'destroyer', x: 0, y: 8, dir: 'h' },
];
const FLEET_B = [
  { type: 'carrier', x: 9, y: 0, dir: 'v' }, { type: 'battleship', x: 7, y: 0, dir: 'v' }, { type: 'cruiser', x: 5, y: 5, dir: 'v' },
  { type: 'submarine', x: 1, y: 9, dir: 'h' }, { type: 'destroyer', x: 8, y: 8, dir: 'h' },
];
const cellsOf = (f: any[]) => f.flatMap((p) => Array.from({ length: { carrier: 5, battleship: 4, cruiser: 3, submarine: 3, destroyer: 2 }[p.type as string]! }, (_, i) => (p.dir === 'h' ? { x: p.x + i, y: p.y } : { x: p.x, y: p.y + i })));

beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), 'irontide-'));
  proc = spawn(process.execPath, ['--import', 'tsx', 'src/index.ts'], {
    cwd: path.resolve(__dirname, '..'),
    env: { ...process.env, PORT: String(PORT), DB_PATH: path.join(dir, 'test.sqlite'), LOG_LEVEL: 'warn', JWT_SECRET: 'test-secret', AI_DELAY_MS: '20' },
    stdio: ['ignore', 'inherit', 'inherit'],
  });
  await waitUp();
});

afterAll(() => {
  proc?.kill('SIGTERM');
  rmSync(dir, { recursive: true, force: true });
});

describe('server end-to-end', () => {
  let admin: string, bob: string;

  it('first-run setup, user admin, login', async () => {
    expect((await req('GET', '/api/setup/status')).data.needsSetup).toBe(true);
    const s = await req('POST', '/api/setup', { username: 'Halsey', email: 'h@example.com', password: 'password1' });
    expect(s.status).toBe(201);
    admin = s.cookie!;
    expect((await req('POST', '/api/setup', { username: 'Other', email: 'x@example.com', password: 'password1' })).status).toBe(409);
    const c = await req('POST', '/api/admin/users', { username: 'Bob', email: 'b@example.com', password: 'password1', role: 'player' }, admin);
    expect(c.status).toBe(201);
    const l = await req('POST', '/api/auth/login', { username: 'bob', password: 'password1' });
    expect(l.status).toBe(200);
    bob = l.cookie!;
    expect((await req('GET', '/api/admin/users', undefined, bob)).status).toBe(403);
  });

  it('logout clears the session cookie, even when an empty JSON body is sent', async () => {
    const l = await req('POST', '/api/auth/login', { username: 'bob', password: 'password1' });
    const res = await fetch(BASE + '/api/auth/logout', { method: 'POST', headers: { 'content-type': 'application/json', cookie: l.cookie! } });
    expect(res.status).toBe(200);
    const sc = res.headers.get('set-cookie') ?? '';
    expect(sc).toMatch(/irontide_session=;/);
    expect(sc).toMatch(/Expires=Thu, 01 Jan 1970/);
    const bad = await fetch(BASE + '/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{not json' });
    expect(bad.status).toBe(400);
  });

  it('challenge → placement → full battle, without leaking fleets', async () => {
    const a = await connect(admin);
    const b = await connect(bob);
    a.emit('presence:state', { active: true });
    b.emit('presence:state', { active: true });
    await waitFor(a, 'presence', (d) => d.users.length === 2);

    const sent = await emit(a, 'challenge:send', { to: (await req('GET', '/api/auth/me', undefined, bob)).data.user.id, mode: 'classic', shotClock: 0 });
    expect(sent.ok).toBe(true);
    const ch = await waitFor(b, 'challenge');
    const acc = await emit(b, 'challenge:respond', { id: ch.id, accept: true });
    expect(acc.ok).toBe(true);
    const gameId = acc.gameId;
    await waitFor(a, 'game:start', (d) => d.gameId === gameId);

    expect((await emit(a, 'game:place', { gameId, fleet: FLEET_A.slice(1) })).ok).toBe(false);
    expect((await emit(a, 'game:place', { gameId, fleet: FLEET_A })).ok).toBe(true);
    expect((await emit(b, 'game:place', { gameId, fleet: FLEET_B })).ok).toBe(true);
    const joined = await emit(a, 'game:join', { gameId });
    expect(joined.state.phase).toBe('battle');

    // Fight: whoever's turn it is fires at the next enemy square (A hits, B misses on purpose).
    const targetsForA = cellsOf(FLEET_B);
    const missesForB = [];
    for (let y = 0; y < 10; y++) for (let x = 5; x < 10; x++) missesForB.push({ x, y }); // FLEET_A is in columns 0-4
    let state = joined.state;
    let guard = 0;
    while (state.phase === 'battle' && guard++ < 80) {
      const aTurn = state.turn === 'you';
      const r = aTurn ? await emit(a, 'game:fire', { gameId, cells: [targetsForA.shift()] }) : await emit(b, 'game:fire', { gameId, cells: [missesForB.shift()] });
      expect(r.ok).toBe(true);
      state = (await emit(a, 'game:join', { gameId })).state;
    }
    expect(state.phase).toBe('finished');
    expect(state.winner).toBe('you');
    expect(state.opponent.fleet).toHaveLength(5);
    await waitFor(a, 'achievements');

    // Leak check: before the end, nothing Bob received may contain A's fleet (and vice versa).
    const finishedAt = (inbox: any[]) => inbox.findIndex((m) => (m.data?.state ?? m.data)?.phase === 'finished');
    for (const [sock, secret] of [[b, FLEET_A], [a, FLEET_B]] as const) {
      const before = sock.inbox.slice(0, finishedAt(sock.inbox));
      for (const m of before) {
        const st = m.data?.state ?? (m.ev === 'game:state' ? m.data : null);
        if (st) expect(st.opponent.fleet).toBeUndefined();
        const json = JSON.stringify(m.data ?? '');
        for (const p of secret) expect(json).not.toContain(JSON.stringify(p));
      }
    }

    // Stats and rating were recorded.
    const prof = await req('GET', '/api/users/me/profile', undefined, admin);
    expect(prof.data.stats.wins).toBe(1);
    expect(prof.data.user.ratings.classic).toBeGreaterThan(1200);
    expect(prof.data.achievements.find((x: any) => x.slug === 'untouchable').awardedAt).not.toBeNull();
    const replay = await req('GET', `/api/games/${gameId}/replay`, undefined, bob);
    expect(replay.data.players[0].fleet).toHaveLength(5);

    // Rematch needs both captains.
    const r1 = await emit(a, 'game:rematch', { gameId });
    expect(r1.waiting).toBe(true);
    await waitFor(b, 'game:rematch:offered');
    const r2 = await emit(b, 'game:rematch', { gameId });
    expect(r2.gameId).toBeGreaterThan(gameId);
    a.disconnect();
    b.disconnect();
  });

  it('guest invite link and a battle against the computer', async () => {
    const inv = await req('POST', '/api/guest-invites', { mode: 'salvo', shotClock: 30 }, admin);
    expect(inv.status).toBe(201);
    const info = await req('GET', `/api/guest-invites/${inv.data.token}`);
    expect(info.data.host).toBe('Halsey');
    const join = await req('POST', `/api/guest-invites/${inv.data.token}/accept`, { callsign: 'Nimitz' });
    expect(join.status).toBe(200);
    expect(join.data.user.guest).toBe(true);
    const guest = join.cookie!;
    expect((await req('POST', `/api/guest-invites/${inv.data.token}/accept`, { callsign: 'Other' })).status).toBe(410);
    expect((await req('GET', '/api/users/leaderboard', undefined, guest)).status).toBe(403);

    const g = await connect(guest);
    const st = await emit(g, 'game:join', { gameId: join.data.gameId });
    expect(st.ok).toBe(true);
    expect(st.state.mode).toBe('salvo');
    expect(st.state.shotClock).toBe(30);

    // Guest plays the ensign; fires at every square in order until someone wins.
    const vs = await emit(g, 'game:vsComputer', { level: 'ensign', mode: 'classic' });
    const gid = vs.gameId;
    expect((await emit(g, 'game:place', { gameId: gid, fleet: FLEET_A })).ok).toBe(true);
    let state = (await emit(g, 'game:join', { gameId: gid })).state;
    let n = 0;
    while (state.phase === 'battle' && n < 100) {
      if (state.turn === 'you') {
        const c = { x: n % 10, y: Math.floor(n / 10) };
        n++;
        const r = await emit(g, 'game:fire', { gameId: gid, cells: [c] });
        expect(r.ok).toBe(true);
      } else {
        await waitFor(g, 'game:event', (d) => d.gameId === gid && d.entry.by === 'opponent' && d.entry.turnNo >= state.turnNo, 6000);
      }
      state = (await emit(g, 'game:join', { gameId: gid })).state;
    }
    expect(state.phase).toBe('finished');
    g.disconnect();
  }, 60000);
});
