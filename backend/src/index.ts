import Fastify from 'fastify';
import { Server as SocketIOServer } from 'socket.io';
import { config } from './config.js';
import { migrate } from './db/migrate.js';
import { getDb, closeDb } from './db/client.js';
import authPlugin from './plugins/auth.js';
import { authRoutes } from './routes/auth.js';
import { adminRoutes } from './routes/admin.js';
import { userRoutes } from './routes/users.js';
import { gameRoutes } from './routes/games.js';
import { inviteRoutes } from './routes/invites.js';
import { chatRoutes } from './routes/chat.js';
import { initSocket } from './realtime/socket.js';
import { resumeAll, stopAllTimers, abandonStale } from './services/games.js';

async function main() {
  migrate();

  const app = Fastify({ logger: { level: config.logLevel }, trustProxy: config.trustProxy });
  // Treat an empty JSON body as {} instead of rejecting the request (older clients sent
  // "Content-Type: application/json" with no body on logout).
  app.addContentTypeParser('application/json', { parseAs: 'string' }, (_req, body, done) => {
    const text = typeof body === 'string' ? body : body.toString('utf8');
    if (!text.trim()) return done(null, {});
    try {
      done(null, JSON.parse(text));
    } catch {
      const err = new Error('Invalid JSON body') as Error & { statusCode?: number };
      err.statusCode = 400;
      done(err, undefined);
    }
  });
  await app.register(authPlugin);
  app.addHook('preHandler', app.authenticate);

  app.get('/health', { logLevel: 'warn' }, async (_req, reply) => reply.send({ ok: true }));
  app.get('/api/health', async (_req, reply) => {
    const db = getDb();
    const users = (db.prepare('SELECT COUNT(*) AS c FROM users WHERE is_guest = 0').get() as { c: number }).c;
    const battles = (db.prepare("SELECT COUNT(*) AS c FROM games WHERE status = 'battle'").get() as { c: number }).c;
    reply.send({ ok: true, users, battles });
  });

  await app.register(authRoutes);
  await app.register(adminRoutes);
  await app.register(userRoutes);
  await app.register(gameRoutes);
  await app.register(inviteRoutes);
  await app.register(chatRoutes);

  app.setNotFoundHandler((req, reply) => reply.code(404).send({ error: 'not found', path: req.url }));
  app.setErrorHandler((err, req, reply) => {
    req.log.error(err);
    reply.code(err.statusCode || 500).send({ error: err.message || 'server error' });
  });

  await app.listen({ port: config.port, host: '0.0.0.0' });
  const cors = config.publicBaseUrl ? { origin: config.publicBaseUrl, credentials: true } : { origin: true, credentials: true };
  // Socket.IO shares Fastify's HTTP server, so REST and WebSocket use one port.
  const io = new SocketIOServer(app.server, { path: '/socket.io', cors, maxHttpBufferSize: 1e5, serveClient: false });
  initSocket(io, app.log);
  abandonStale();
  const sweeper = setInterval(() => { const n = abandonStale(); if (n) app.log.info(`closed ${n} abandoned battle(s)`); }, 60 * 60 * 1000);
  const resumed = resumeAll();
  app.log.info(`Iron Tide ready on :${config.port} (${resumed} battle(s) resumed)`);

  const onShutdown = async (signal: string) => {
    app.log.info(`received ${signal}, shutting down`);
    try {
      clearInterval(sweeper);
      stopAllTimers();
      io.close();
      await app.close();
      closeDb();
    } catch (e) {
      app.log.error(e as any);
    } finally {
      process.exit(0);
    }
  };
  process.on('SIGTERM', () => onShutdown('SIGTERM'));
  process.on('SIGINT', () => onShutdown('SIGINT'));
}

main().catch((err) => {
  console.error('fatal boot error', err);
  process.exit(1);
});
