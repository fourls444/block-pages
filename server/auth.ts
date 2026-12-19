import { randomBytes } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { query, type DbUser } from './db';

export const SESSION_COOKIE = 'sid';
const SESSION_TTL_MS = Math.max(10, Number(process.env.SESSION_TTL_SECONDS || 7200)) * 1000;

export interface SafeUser {
  id: number;
  username: string;
  email: string;
  role: 'super_admin' | 'general_user';
  status: 'pending' | 'active' | 'disabled';
  createdAt: string;
}

export function toSafeUser(row: DbUser): SafeUser {
  return {
    id: row.id,
    username: row.username,
    email: row.email,
    role: row.role,
    status: row.status,
    createdAt: row.created_at,
  };
}

export function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    const key = part.slice(0, idx).trim();
    const value = part.slice(idx + 1).trim();
    if (key) out[key] = decodeURIComponent(value);
  }
  return out;
}

export async function createSession(userId: number): Promise<{ token: string; expiresAt: number }> {
  const now = Date.now();
  await query('DELETE FROM sessions WHERE expires_at < $1', [now]);
  const token = randomBytes(32).toString('hex');
  const expiresAt = now + SESSION_TTL_MS;
  await query('INSERT INTO sessions (token, user_id, expires_at) VALUES ($1, $2, $3)', [token, userId, expiresAt]);
  return { token, expiresAt };
}

export function setSessionCookie(res: Response, token: string) {
  const parts = [
    `${SESSION_COOKIE}=${token}`,
    'HttpOnly',
    'Path=/',
    'SameSite=Lax',
    `Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`,
  ];
  if (process.env.COOKIE_SECURE === 'true') parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(res: Response) {
  res.setHeader('Set-Cookie', `${SESSION_COOKIE}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0`);
}

export async function getSessionUser(req: Request): Promise<SafeUser | null> {
  const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
  if (!token) return null;
  const result = await query<DbUser & { session_expires_at: string }>(
    `SELECT u.*, s.expires_at AS session_expires_at
     FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token = $1`,
    [token],
  );
  const row = result.rows[0];
  if (!row) return null;
  if (Number(row.session_expires_at) < Date.now()) {
    await query('DELETE FROM sessions WHERE token = $1', [token]);
    return null;
  }
  // บัญชีที่ถูกระงับหรือยังรออนุมัติใช้งาน session เดิมไม่ได้
  if (row.status !== 'active') return null;
  return toSafeUser(row);
}

declare global {
  namespace Express {
    interface Request {
      user?: SafeUser;
    }
  }
}

/** แนบผู้ใช้ปัจจุบันจาก cookie ให้ทุกคำขอ */
export async function attachUser(req: Request, _res: Response, next: NextFunction) {
  try {
    const user = await getSessionUser(req);
    if (user) req.user = user;
    next();
  } catch (error) {
    next(error);
  }
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  if (!req.user) {
    res.status(401).json({ error: 'กรุณาเข้าสู่ระบบก่อน' });
    return;
  }
  next();
}

export function requireAdmin(req: Request, res: Response, next: NextFunction) {
  if (!req.user) {
    res.status(401).json({ error: 'กรุณาเข้าสู่ระบบก่อน' });
    return;
  }
  if (req.user.role !== 'super_admin') {
    res.status(403).json({ error: 'เฉพาะ Super Admin เท่านั้น' });
    return;
  }
  next();
}
