import { Router } from 'express';
import { runTransaction } from '../blocks-util';
import { query } from '../db';
import { requireAdmin, requireAuth } from '../auth';

export const usersRouter = Router();
usersRouter.use(requireAuth);

// GET /api/users — Super Admin เห็นข้อมูลครบ ส่วนผู้ใช้ทั่วไปเห็นเฉพาะรายชื่อไว้เลือกตอนแชร์
usersRouter.get('/', async (req, res) => {
  const user = req.user!;
  if (user.role === 'super_admin') {
    const result = await query<{
      id: number;
      username: string;
      email: string;
      role: string;
      status: string;
      created_at: string;
    }>('SELECT id, username, email, role, status, created_at FROM users ORDER BY id ASC');
    res.json({
      users: result.rows.map((row) => ({
        id: row.id,
        username: row.username,
        email: row.email,
        role: row.role,
        status: row.status,
        createdAt: row.created_at,
      })),
    });
    return;
  }
  const result = await query('SELECT id, username, email FROM users WHERE status = \'active\' ORDER BY username ASC');
  res.json({ users: result.rows });
});

// ล็อกสองบัญชีตามลำดับเดียวกัน แล้วตรวจผู้สั่งอีกครั้งหลังรอคิว
// ห้ามแก้ตัวเอง จึงมีผู้ดูแลที่ active เหลืออย่างน้อยหนึ่งคนเสมอ
async function manageUser(req: import('express').Request, res: import('express').Response) {
  const actorId = req.user!.id;
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id <= 0 || id === actorId) {
    res.status(400).json({ error: id === actorId ? 'ไม่สามารถลบหรือแก้สิทธิ์บัญชีตนเองได้' : 'รหัสผู้ใช้ไม่ถูกต้อง' });
    return;
  }
  const result = await runTransaction(async client => {
    const { rows } = await client.query<{ id: number; role: string; status: string }>(
      'SELECT id, role, status FROM users WHERE id IN ($1,$2) ORDER BY id FOR UPDATE', [actorId, id],
    );
    const actor = rows.find(row => row.id === actorId);
    const target = rows.find(row => row.id === id);
    if (actor?.role !== 'super_admin' || actor.status !== 'active') {
      return { status: 401, body: { error: 'สิทธิ์เปลี่ยนแล้ว กรุณาเข้าสู่ระบบใหม่' } };
    }
    if (!target) return { status: 404, body: { error: 'ไม่พบผู้ใช้นี้' } };
    if (req.method === 'DELETE') {
      const owned = await client.query('SELECT 1 FROM pages WHERE owner_id=$1 LIMIT 1', [id]);
      if (owned.rowCount) return { status: 409, body: { error: 'ยังลบไม่ได้ เพราะบัญชีนี้เป็นเจ้าของเอกสาร' } };
      await client.query('DELETE FROM users WHERE id=$1', [id]);
      return { status: 200, body: { ok: true } };
    }
    const status = req.body?.status ?? target.status;
    const role = req.body?.role ?? target.role;
    if (!['pending','active','disabled'].includes(status) || !['super_admin','general_user'].includes(role)) {
      return { status: 400, body: { error: 'สถานะหรือสิทธิ์ไม่ถูกต้อง' } };
    }
    const updated = await client.query(
      'UPDATE users SET status=$1, role=$2 WHERE id=$3 RETURNING id, username, email, role, status, created_at AS "createdAt"',
      [status, role, id],
    );
    if (status !== 'active' || role !== target.role) {
      await client.query('DELETE FROM sessions WHERE user_id=$1', [id]);
    }
    return { status: 200, body: { user: updated.rows[0] } };
  });
  res.status(result.status).json(result.body);
}

usersRouter.patch('/:id', requireAdmin, manageUser);
usersRouter.delete('/:id', requireAdmin, manageUser);
