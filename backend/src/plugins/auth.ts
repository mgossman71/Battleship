import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import fp from 'fastify-plugin';
import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import { config } from '../config.js';
import { signToken, verifyToken, type TokenPayload } from '../auth/token.js';
import { mapUser, type UserRow } from '../db/mappers.js';
import type { User } from '../db/mappers.js';

declare module 'fastify' {
  interface FastifyRequest {
    user: User | null;
    token: string | null;
  }
  interface FastifyInstance {
    authenticate: (req: FastifyRequest, reply: FastifyReply) => Promise<void>;
    requireAuth: (req: FastifyRequest, reply: FastifyReply) => Promise<void>;
    requireAdmin: (req: FastifyRequest, reply: FastifyReply) => Promise<void>;
    /** Signed in with a real account (not a guest invite session). */
    requireMember: (req: FastifyRequest, reply: FastifyReply) => Promise<void>;
    startSession: (reply: FastifyReply, payload: TokenPayload) => void;
    endSession: (reply: FastifyReply) => void;
  }
}

function readCookie(req: FastifyRequest): string | null {
  const raw = req.cookies?.[config.cookieName];
  if (!raw) return null;
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

const authPlugin = fp(async (app: FastifyInstance) => {
  await app.register(cookie);
  if (config.publicBaseUrl) {
    await app.register(cors, { origin: config.publicBaseUrl, credentials: true });
  }

  app.decorateRequest('user', null);
  app.decorateRequest('token', null);

  app.decorate('startSession', (reply: FastifyReply, payload: TokenPayload) => {
    const token = signToken(payload);
    reply.setCookie(config.cookieName, token, {
      path: '/',
      httpOnly: true,
      sameSite: 'lax',
      secure: config.cookieSecure,
      maxAge: payload.role === 'guest' ? 60 * 60 * 24 * 7 : 60 * 60 * 24 * 30,
    });
  });

  app.decorate('endSession', (reply: FastifyReply) => {
    reply.clearCookie(config.cookieName, { path: '/' });
  });

  app.decorate('authenticate', async (req) => {
    const token = readCookie(req);
    req.token = token;
    if (!token) return;
    const payload = verifyToken(token);
    if (!payload) return;
    const db = (await import('../db/client.js')).getDb();
    const row = db.prepare('SELECT * FROM users WHERE id = ? AND is_active = 1').get(payload.uid) as UserRow | undefined;
    if (row) req.user = mapUser(row);
  });

  app.decorate('requireAuth', async (req, reply) => {
    if (!req.user) {
      reply.code(401).send({ error: 'unauthorized' });
      return;
    }
  });

  app.decorate('requireMember', async (req, reply) => {
    if (!req.user) {
      reply.code(401).send({ error: 'unauthorized' });
      return;
    }
    if (req.user.guest) reply.code(403).send({ error: 'Guests can only play the battle they were invited to. Create an account for the full wardroom.' });
  });

  app.decorate('requireAdmin', async (req, reply) => {
    if (!req.user) {
      reply.code(401).send({ error: 'unauthorized' });
      return;
    }
    if (req.user.role !== 'admin' || req.user.guest) {
      reply.code(403).send({ error: 'forbidden' });
    }
  });
});

export default authPlugin;
