import type { FastifyInstance } from 'fastify';
import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { getDb } from '../db/client.js';
import { MODES } from '../game/rules.js';
import { createGame } from '../services/games.js';
import { emitToUser } from '../realtime/socket.js';
import { toSelfUser, type UserRow } from '../db/mappers.js';

const guestInviteSchema = z.object({
  mode: z.enum(MODES as [string, ...string[]]).default('classic'),
  shotClock: z.union([z.literal(0), z.literal(30), z.literal(60)]).default(0),
});
const callsignSchema = z.object({
  callsign: z.string().trim().min(2, 'Callsign must be 2-20 characters.').max(20, 'Callsign must be 2-20 characters.').regex(/^[\p{L}\p{N} _.'-]+$/u, 'Letters, numbers and spaces only.'),
});

function inviteRow(token: string) {
  return getDb()
    .prepare('SELECT gi.*, u.username AS host_name, u.is_active AS host_active FROM guest_invites gi JOIN users u ON u.id = gi.host_id WHERE gi.token = ?')
    .get(token) as any;
}

export async function inviteRoutes(app: FastifyInstance) {
  const member = { preHandler: [app.requireMember] };

  // ---- Registration invite codes (when open registration is off) ----
  app.post('/api/invites', member, async (req, reply) => {
    const code = randomBytes(5).toString('hex').toUpperCase();
    getDb().prepare('INSERT INTO invite_codes (code, created_by) VALUES (?, ?)').run(code, req.user!.id);
    return reply.code(201).send({ code });
  });
  app.get('/api/invites', member, async (req, reply) => {
    const rows = getDb()
      .prepare('SELECT ic.code, ic.created_at, u.username AS used_by FROM invite_codes ic LEFT JOIN users u ON u.id = ic.used_by WHERE ic.created_by = ? ORDER BY ic.created_at DESC LIMIT 30')
      .all(req.user!.id);
    return reply.send({ invites: rows });
  });

  // ---- Guest battle links: play a friend who has no account ----
  app.post('/api/guest-invites', member, async (req, reply) => {
    const parsed = guestInviteSchema.safeParse(req.body ?? {});
    if (!parsed.success) return reply.code(400).send({ error: 'invalid input' });
    const token = randomBytes(12).toString('base64url');
    getDb().prepare('INSERT INTO guest_invites (token, host_id, mode, shot_clock) VALUES (?, ?, ?, ?)').run(token, req.user!.id, parsed.data.mode, parsed.data.shotClock);
    return reply.code(201).send({ token, mode: parsed.data.mode, shotClock: parsed.data.shotClock });
  });

  app.get('/api/guest-invites/:token', async (req, reply) => {
    const inv = inviteRow((req.params as { token: string }).token);
    if (!inv || !inv.host_active) return reply.code(404).send({ error: 'This invitation is not valid.' });
    return reply.send({ host: inv.host_name, mode: inv.mode, shotClock: inv.shot_clock, used: !!inv.used_at, gameId: inv.game_id });
  });

  app.post('/api/guest-invites/:token/accept', async (req, reply) => {
    const token = (req.params as { token: string }).token;
    const db = getDb();
    const inv = inviteRow(token);
    if (!inv || !inv.host_active) return reply.code(404).send({ error: 'This invitation is not valid.' });

    // The guest who already used this link (same browser) just goes back to the battle.
    if (inv.used_at) {
      if (req.user && inv.game_id) {
        const g = db.prepare('SELECT p1_id FROM games WHERE id = ?').get(inv.game_id) as { p1_id: number } | undefined;
        if (g?.p1_id === req.user.id) return reply.send({ gameId: inv.game_id, user: null });
      }
      return reply.code(410).send({ error: 'This invitation has already been used. Ask your host for a new link.' });
    }
    if (req.user && req.user.id === inv.host_id) return reply.code(400).send({ error: "That's your own invitation. Send the link to a friend." });

    let player: { id: number; name: string; guest: boolean };
    let selfUser = null;
    if (req.user && !req.user.guest) {
      // A signed-in member can accept too; it's an ordinary unrated battle for them.
      player = { id: req.user.id, name: req.user.username, guest: false };
    } else {
      const parsed = callsignSchema.safeParse(req.body ?? {});
      if (!parsed.success) return reply.code(400).send({ error: parsed.error.issues[0]?.message ?? 'Pick a callsign.' });
      const base = `${parsed.data.callsign} (guest)`;
      let name = base;
      for (let n = 2; db.prepare('SELECT 1 FROM users WHERE lower(username) = lower(?)').get(name); n++) name = `${parsed.data.callsign} (guest ${n})`;
      const info = db.prepare("INSERT INTO users (username, email, password_hash, role, is_guest) VALUES (?, NULL, '!', 'player', 1)").run(name);
      const uid = Number(info.lastInsertRowid);
      player = { id: uid, name, guest: true };
      app.startSession(reply, { uid, role: 'guest' });
      selfUser = toSelfUser(db.prepare('SELECT * FROM users WHERE id = ?').get(uid) as UserRow);
    }

    const claim = db.prepare("UPDATE guest_invites SET used_at = datetime('now') WHERE token = ? AND used_at IS NULL").run(token);
    if (!claim.changes) return reply.code(410).send({ error: 'This invitation has already been used.' });
    const m = createGame({
      mode: inv.mode, shotClock: inv.shot_clock, rated: false,
      p0: { userId: inv.host_id, name: inv.host_name }, p1: { userId: player.id, name: player.name, guest: player.guest },
      firstTurn: Math.random() < 0.5 ? 0 : 1,
    });
    db.prepare('UPDATE guest_invites SET game_id = ? WHERE token = ?').run(m.id, token);
    emitToUser(inv.host_id, 'game:start', { gameId: m.id, guest: player.name });
    return reply.send({ gameId: m.id, user: selfUser });
  });
}
