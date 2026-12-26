import type { FastifyInstance } from 'fastify';
import { getDb } from '../db/client.js';
import { activeGamesFor } from '../services/games.js';
import type { MatchState } from '../game/match.js';

export async function gameRoutes(app: FastifyInstance) {
  const auth = { preHandler: [app.requireAuth] };

  /** My recent battles: finished history plus the ones still in progress. */
  app.get('/api/games', auth, async (req, reply) => {
    const uid = req.user!.id;
    const rows = getDb()
      .prepare(`SELECT g.id, g.mode, g.shot_clock, g.rated, g.vs_computer, g.ai_level, g.status, g.p0_id, g.p1_id, g.p0_name, g.p1_name,
                       g.winner, g.end_reason, g.created_at, g.ended_at,
                       gp.shots, gp.hits, gp.rating_before, gp.rating_after
                FROM games g LEFT JOIN game_players gp ON gp.game_id = g.id AND gp.user_id = ?
                WHERE g.p0_id = ? OR g.p1_id = ? ORDER BY g.id DESC LIMIT 100`)
      .all(uid, uid, uid) as any[];
    const games = rows.map((r) => {
      const side = r.p0_id === uid ? 0 : 1;
      return {
        id: r.id, mode: r.mode, shotClock: r.shot_clock, rated: !!r.rated, vsComputer: !!r.vs_computer, aiLevel: r.ai_level,
        status: r.status, opponent: side === 0 ? r.p1_name : r.p0_name,
        result: r.status === 'finished' ? (r.end_reason === 'abandoned' ? 'abandoned' : r.winner === side ? 'win' : 'loss') : null,
        endReason: r.end_reason, createdAt: r.created_at, endedAt: r.ended_at,
        shots: r.shots, hits: r.hits,
        ratingDelta: r.rating_after != null && r.rating_before != null ? r.rating_after - r.rating_before : null,
      };
    });
    return reply.send({ games, active: activeGamesFor(uid).map((g) => g.id) });
  });

  /** Full record of a finished battle, both fleets revealed, for the replay page. */
  app.get('/api/games/:id/replay', auth, async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    const row = getDb().prepare('SELECT status, state_json FROM games WHERE id = ?').get(id) as { status: string; state_json: string } | undefined;
    if (!row) return reply.code(404).send({ error: 'Battle not found.' });
    if (row.status !== 'finished') return reply.code(409).send({ error: 'That battle is still being fought.' });
    const m = JSON.parse(row.state_json) as MatchState;
    const uid = req.user!.id;
    const viewer = m.players[0].userId === uid ? 0 : m.players[1].userId === uid ? 1 : null;
    if (req.user!.guest && viewer === null) return reply.code(403).send({ error: 'forbidden' });
    return reply.send({
      id: m.id, mode: m.mode, viewer, winner: m.winner, endReason: m.endReason, createdAt: m.createdAt, endedAt: m.endedAt,
      players: m.players.map((p) => ({ name: p.name, ai: p.ai, guest: p.guest, fleet: p.board.fleet, shotsFired: p.shotsFired, hits: p.hits, bestStreak: p.bestStreak })),
      log: m.log,
    });
  });
}
