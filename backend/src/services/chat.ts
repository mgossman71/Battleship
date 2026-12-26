import { getDb } from '../db/client.js';

export const WARDROOM = 'wardroom';
export const MAX_LEN = 500;

export interface ChatMessage { id: number; from: { id: number; username: string }; text: string; at: string }

export function saveMessage(channel: string, senderId: number, text: string): ChatMessage {
  const db = getDb();
  const info = db.prepare('INSERT INTO chat_messages (channel, sender_id, body) VALUES (?, ?, ?)').run(channel, senderId, text);
  return getMessage(Number(info.lastInsertRowid))!;
}

function getMessage(id: number): ChatMessage | null {
  const r = getDb()
    .prepare('SELECT m.id, m.body, m.created_at, u.id AS uid, u.username FROM chat_messages m JOIN users u ON u.id = m.sender_id WHERE m.id = ?')
    .get(id) as any;
  return r ? { id: r.id, from: { id: r.uid, username: r.username }, text: r.body, at: r.created_at } : null;
}

export function history(channel: string, limit = 60): ChatMessage[] {
  const rows = getDb()
    .prepare('SELECT m.id, m.body, m.created_at, u.id AS uid, u.username FROM chat_messages m JOIN users u ON u.id = m.sender_id WHERE m.channel = ? ORDER BY m.id DESC LIMIT ?')
    .all(channel, limit) as any[];
  return rows.reverse().map((r) => ({ id: r.id, from: { id: r.uid, username: r.username }, text: r.body, at: r.created_at }));
}
