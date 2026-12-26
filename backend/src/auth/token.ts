import jwt from 'jsonwebtoken';
import { config } from '../config.js';

export type Role = 'admin' | 'player' | 'guest';

export interface TokenPayload {
  uid: number;
  role: Role;
}

export function signToken(payload: TokenPayload): string {
  const expiresIn = payload.role === 'guest' ? config.guestExpiresIn : config.jwtExpiresIn;
  return jwt.sign(payload, config.jwtSecret, { expiresIn } as jwt.SignOptions);
}

export function verifyToken(token: string): TokenPayload | null {
  try {
    const decoded = jwt.verify(token, config.jwtSecret) as jwt.JwtPayload & TokenPayload;
    if (typeof decoded.uid !== 'number') return null;
    return { uid: decoded.uid, role: decoded.role };
  } catch {
    return null;
  }
}
