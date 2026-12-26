import { getDb } from './client.js';
import { ACHIEVEMENTS } from '../game/achievements.js';

/** Idempotent schema creation: runs on every boot so a fresh volume initialises itself. */
export function migrate(): void {
  const db = getDb();
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      email TEXT UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'player',
      is_guest INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      rating_classic INTEGER NOT NULL DEFAULT 1200,
      rating_tactical INTEGER NOT NULL DEFAULT 1200,
      games_played INTEGER NOT NULL DEFAULT 0,
      wins INTEGER NOT NULL DEFAULT 0,
      losses INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS invite_codes (
      code TEXT PRIMARY KEY,
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      used_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- One-time links that let a friend join a battle without an account.
    CREATE TABLE IF NOT EXISTS guest_invites (
      token TEXT PRIMARY KEY,
      host_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      mode TEXT NOT NULL,
      shot_clock INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      used_at TEXT,
      game_id INTEGER
    );

    CREATE TABLE IF NOT EXISTS games (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      mode TEXT NOT NULL,
      shot_clock INTEGER NOT NULL DEFAULT 0,
      rated INTEGER NOT NULL DEFAULT 0,
      vs_computer INTEGER NOT NULL DEFAULT 0,
      ai_level TEXT,
      status TEXT NOT NULL DEFAULT 'placement',
      p0_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      p1_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      p0_name TEXT NOT NULL,
      p1_name TEXT NOT NULL,
      winner INTEGER,
      end_reason TEXT,
      state_json TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      ended_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_games_status ON games(status);
    CREATE INDEX IF NOT EXISTS idx_games_p0 ON games(p0_id);
    CREATE INDEX IF NOT EXISTS idx_games_p1 ON games(p1_id);

    -- Per-player result of each finished game (fast stats and history).
    CREATE TABLE IF NOT EXISTS game_players (
      game_id INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
      side INTEGER NOT NULL,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      won INTEGER NOT NULL,
      shots INTEGER NOT NULL,
      hits INTEGER NOT NULL,
      best_streak INTEGER NOT NULL,
      ships_lost INTEGER NOT NULL,
      rating_before INTEGER,
      rating_after INTEGER,
      PRIMARY KEY (game_id, side)
    );
    CREATE INDEX IF NOT EXISTS idx_gp_user ON game_players(user_id);

    CREATE TABLE IF NOT EXISTS ratings_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      game_id INTEGER REFERENCES games(id) ON DELETE SET NULL,
      pool TEXT NOT NULL,
      rating_before INTEGER NOT NULL,
      rating_after INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_ratings_user ON ratings_history(user_id, id);

    CREATE TABLE IF NOT EXISTS achievements (
      slug TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      icon TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS user_achievements (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      slug TEXT NOT NULL REFERENCES achievements(slug) ON DELETE CASCADE,
      awarded_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (user_id, slug)
    );

    -- The wardroom (lobby) radio chat.
    CREATE TABLE IF NOT EXISTS chat_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      channel TEXT NOT NULL,
      sender_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      body TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_chat_channel ON chat_messages(channel, id);
  `);

  const up = db.prepare('INSERT INTO achievements (slug, title, description, icon) VALUES (?, ?, ?, ?) ON CONFLICT(slug) DO UPDATE SET title = excluded.title, description = excluded.description, icon = excluded.icon');
  for (const a of ACHIEVEMENTS) up.run(a.slug, a.title, a.description, a.icon);
}
