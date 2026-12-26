import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';

function bool(v: string | undefined, def = false): boolean {
  if (v === undefined || v === '') return def;
  return ['1', 'true', 'yes', 'on'].includes(v.trim().toLowerCase());
}

function str(v: string | undefined, def = ''): string {
  return v === undefined || v === '' ? def : v;
}

export const config = {
  env: str(process.env.NODE_ENV, 'development'),
  port: Number(process.env.API_PORT || process.env.PORT || 8787),

  jwtSecret: str(process.env.JWT_SECRET, 'insecure-dev-secret-change-me'),
  jwtExpiresIn: str(process.env.JWT_EXPIRES_IN, '30d'),
  guestExpiresIn: str(process.env.GUEST_EXPIRES_IN, '7d'),

  cookieName: str(process.env.COOKIE_NAME, 'irontide_session'),
  cookieSecure: bool(process.env.COOKIE_SECURE, false),
  trustProxy: bool(process.env.TRUST_PROXY, false),
  publicBaseUrl: str(process.env.PUBLIC_BASE_URL, '').replace(/\/+$/, ''),

  allowOpenRegistration: bool(process.env.ALLOW_OPEN_REGISTRATION, false),

  dbPath: str(process.env.DB_PATH, './data/irontide.sqlite'),
  logLevel: str(process.env.LOG_LEVEL, 'info'),
  /** Base pause before the computer answers (lets the human's cinematic play). */
  aiDelayMs: Number(process.env.AI_DELAY_MS || 1400),
};

// No JWT_SECRET given: generate a strong one once and keep it next to the database, so
// sessions survive restarts without anyone having to invent a secret.
if (!process.env.JWT_SECRET) {
  try {
    const file = path.join(path.dirname(config.dbPath), 'jwt_secret');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    if (!fs.existsSync(file)) fs.writeFileSync(file, randomBytes(32).toString('hex'), { mode: 0o600 });
    config.jwtSecret = fs.readFileSync(file, 'utf8').trim();
  } catch (e) {
    console.warn('[irontide] JWT_SECRET is not set and no secret file could be written; using an insecure default.', e);
  }
}

export type AppConfig = typeof config;
