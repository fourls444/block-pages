import { Router } from 'express';
import { hashPassword, query, verifyPassword, type DbUser } from '../db';
import {
  SESSION_COOKIE,
  clearSessionCookie,
  createSession,
  parseCookies,
  setSessionCookie,
  toSafeUser,
} from '../auth';

export const authRouter = Router();

// POST /api/auth/register — สมัครสมาชิกใหม่ สถานะเริ่มต้นเป็น pending รอ Admin อนุมัติ
authRouter.post('/register', async (req, res) => {
  const body = req.body ?? {};
  const username = String(body.username ?? '').trim();
  const email = String(body.email ?? '').trim().toLowerCase();
  const password = String(body.password ?? '');

  const fieldErrors: Record<string, string> = {};
  if (!/^[A-Za-z0-9_.-]{4,20}$/.test(username)) {
    fieldErrors.username = 'ชื่อผู้ใช้ต้องยาว 4–20 ตัว ใช้ได้เฉพาะ a-z A-Z 0-9 . _ -';
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    fieldErrors.email = 'รูปแบบอีเมลไม่ถูกต้อง';
  }
  if (password.length < 8) {
    fieldErrors.password = 'รหัสผ่านต้องมีอย่างน้อย 8 ตัวอักษร';
  }
  if (Object.keys(fieldErrors).length > 0) {
    res.status(400).json({ error: 'ข้อมูลไม่ถูกต้อง', fieldErrors });
    return;
  }

  const dupUsername = await query('SELECT id FROM users WHERE lower(username) = lower($1)', [username]);
  if (dupUsername.rows.length > 0) fieldErrors.username = 'ชื่อผู้ใช้นี้ถูกใช้งานแล้ว';
  const dupEmail = await query('SELECT id FROM users WHERE lower(email) = lower($1)', [email]);
  if (dupEmail.rows.length > 0) fieldErrors.email = 'อีเมลนี้ถูกใช้งานแล้ว';
  if (Object.keys(fieldErrors).length > 0) {
    res.status(409).json({ error: 'ข้อมูลซ้ำกับที่มีอยู่แล้ว', fieldErrors });
    return;
  }

  await query(
    'INSERT INTO users (username, email, password_hash, role, status, created_at) VALUES ($1, $2, $3, $4, $5, $6)',
    [username, email, hashPassword(password), 'general_user', 'pending', new Date().toISOString()],
  );

  res.status(201).json({ message: 'สมัครสมาชิกสำเร็จ กรุณารอผู้ดูแลระบบอนุมัติก่อนเข้าใช้งาน' });
});

// POST /api/auth/login — เข้าสู่ระบบด้วยชื่อผู้ใช้หรืออีเมล
authRouter.post('/login', async (req, res) => {
  const body = req.body ?? {};
  const identifier = String(body.identifier ?? '').trim();
  const password = String(body.password ?? '');

  const fieldErrors: Record<string, string> = {};
  if (!identifier) fieldErrors.identifier = 'กรุณากรอกชื่อผู้ใช้หรืออีเมล';
  if (!password) fieldErrors.password = 'กรุณากรอกรหัสผ่าน';
  if (Object.keys(fieldErrors).length > 0) {
    res.status(400).json({ error: 'ข้อมูลไม่ถูกต้อง', fieldErrors });
    return;
  }

  const result = await query<DbUser>(
    'SELECT * FROM users WHERE lower(username) = lower($1) OR lower(email) = lower($1)',
    [identifier],
  );
  const row = result.rows[0];

  if (!row || !verifyPassword(password, row.password_hash)) {
    res.status(401).json({ error: 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง' });
    return;
  }
  if (row.status === 'pending') {
    res.status(403).json({ error: 'บัญชียังไม่ได้รับการอนุมัติจากผู้ดูแลระบบ' });
    return;
  }
  if (row.status === 'disabled') {
    res.status(403).json({ error: 'บัญชีนี้ถูกระงับการใช้งาน' });
    return;
  }

  const { token } = await createSession(row.id);
  setSessionCookie(res, token);
  res.json({ user: toSafeUser(row) });
});

// GET /api/auth/me — ตรวจสอบ session ปัจจุบัน (ใช้ตอนเปิดหน้าเว็บใหม่)
authRouter.get('/me', (req, res) => {
  if (!req.user) {
    res.status(401).json({ error: 'ยังไม่ได้เข้าสู่ระบบ' });
    return;
  }
  res.json({ user: req.user });
});

// POST /api/auth/logout — ลบ session ในฐานข้อมูลและล้าง cookie
authRouter.post('/logout', async (req, res) => {
  const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
  if (token) await query('DELETE FROM sessions WHERE token = $1', [token]);
  clearSessionCookie(res);
  res.json({ ok: true });
});
