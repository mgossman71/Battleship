import type { FastifyInstance } from 'fastify';
import { history, WARDROOM } from '../services/chat.js';

export async function chatRoutes(app: FastifyInstance) {
  app.get('/api/chat/wardroom', { preHandler: [app.requireMember] }, async (_req, reply) => reply.send({ messages: history(WARDROOM) }));
}
