import type { FastifyInstance } from 'fastify';
import { getDb } from '../db/client.js';
import { toPublicUser, type UserRow } from '../db/mappers.js';
import { ACHIEVEMENTS } from '../game/achievements.js';

function profileStats(userId: number) {
  const db = getDb();
  const agg = db
    .prepare('SELECT COUNT(*) AS games, COALESCE(SUM(won),0) AS wins, COALESCE(SUM(shots),0) AS shots, COALESCE(SUM(hits),0) AS hits, COALESCE(MAX(best_streak),0) AS bestStreak, COALESCE(SUM(ships_lost),0) AS shipsLost FROM game_players WHERE user_id = ?')
    .get(userId) as { games: number; wins: number; shots: number; hits: number; bestStreak: number; shipsLost: number };
  const winShots = db
    .prepare("SELECT AVG(gp.shots) AS avg FROM game_players gp JOIN games g ON g.id = gp.game_id WHERE gp.user_id = ? AND gp.won = 1 AND g.mode = 'classic' AND g.end_reason = 'fleet_destroyed'")
    .get(userId) as { avg: number | null };
  const sunk = db
    .prepare('SELECT COALESCE(SUM(o.ships_lost),0) AS n FROM game_players me JOIN game_players o ON o.game_id = me.game_id AND o.side <> me.side WHERE me.user_id = ?')
    .get(userId) as { n: number };
  return {
    games: agg.games,
    wins: agg.wins,
    losses: agg.games - agg.wins,
    shots: agg.shots,
    hits: agg.hits,
    accuracy: agg.shots ? Math.round((agg.hits / agg.shots) * 1000) / 10 : 0,
    bestStreak: agg.bestStreak,
    shipsSunk: sunk.n,
    shipsLost: agg.shipsLost,
    avgShotsToWin: winShots.avg ? Math.round(winShots.avg * 10) / 10 : null,
  };
}

export async function userRoutes(app: FastifyInstance) {
  const member = { preHandler: [app.requireMember] };

  app.get('/api/users/leaderboard', member, async (req, reply) => {
    const pool = (req.query as { pool?: string }).pool === 'tactical' ? 'tactical' : 'classic';
    const col = pool === 'classic' ? 'rating_classic' : 'rating_tactical';
    const rows = getDb()
      .prepare(`SELECT * FROM users WHERE is_guest = 0 AND is_active = 1 ORDER BY ${col} DESC, wins DESC, username COLLATE NOCASE LIMIT 100`)
      .all() as UserRow[];
    const db = getDb();
    const acc = db.prepare('SELECT COALESCE(SUM(shots),0) AS s, COALESCE(SUM(hits),0) AS h FROM game_players WHERE user_id = ?');
    return reply.send({
      pool,
      leaderboard: rows.map((r) => {
        const a = acc.get(r.id) as { s: number; h: number };
        return { ...toPublicUser(r), accuracy: a.s ? Math.round((a.h / a.s) * 1000) / 10 : 0 };
      }),
    });
  });

  app.get('/api/users/:id/profile', { preHandler: [app.requireAuth] }, async (req, reply) => {
    const raw = (req.params as { id: string }).id;
    const id = raw === 'me' ? req.user!.id : Number(raw);
    const db = getDb();
    const row = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as UserRow | undefined;
    if (!row) return reply.code(404).send({ error: 'Captain not found.' });
    const earned = db.prepare('SELECT slug, awarded_at FROM user_achievements WHERE user_id = ?').all(id) as { slug: string; awarded_at: string }[];
    const earnedMap = new Map(earned.map((e) => [e.slug, e.awarded_at]));
    const ratingHistory = db
      .prepare('SELECT pool, rating_after AS rating, created_at AS at FROM ratings_history WHERE user_id = ? ORDER BY id ASC LIMIT 500')
      .all(id);
    return reply.send({
      user: toPublicUser(row),
      stats: profileStats(id),
      achievements: ACHIEVEMENTS.map((a) => ({ ...a, awardedAt: earnedMap.get(a.slug) ?? null })),
      ratingHistory,
    });
  });
}
