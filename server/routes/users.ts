import { Router } from 'express';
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

// PATCH /api/users/:id — อนุมัติ/ระงับบัญชี หรือเปลี่ยนสิทธิ์ (Super Admin เท่านั้น)
usersRouter.patch('/:id', requireAdmin, async (req, res) => {
  const targetId = Number(req.params.id);
  const targetResult = await query<{ id: number; role: string; status: string }>(
    'SELECT * FROM users WHERE id = $1',
    [targetId],
  );
  const target = targetResult.rows[0];
  if (!target) {
    res.status(404).json({ error: 'ไม่พบผู้ใช้นี้' });
    return;
  }
  const body = req.body ?? {};
  const status = body.status !== undefined ? String(body.status) : target.status;
  const role = body.role !== undefined ? String(body.role) : target.role;

  if (!['pending', 'active', 'disabled'].includes(status)) {
    res.status(400).json({ error: 'สถานะไม่ถูกต้อง' });
    return;
  }
  if (!['super_admin', 'general_user'].includes(role)) {
    res.status(400).json({ error: 'สิทธิ์ไม่ถูกต้อง' });
    return;
  }
  if (target.id === req.user!.id && (status !== target.status || role !== target.role)) {
    res.status(400).json({ error: 'ไม่สามารถเปลี่ยนสิทธิ์หรือสถานะของบัญชีตนเองได้' });
    return;
  }

  await query('UPDATE users SET status = $1, role = $2 WHERE id = $3', [status, role, target.id]);
  // บัญชีที่ถูกระงับต้องออกจากระบบทันที
  if (status !== 'active') await query('DELETE FROM sessions WHERE user_id = $1', [target.id]);

  const updatedResult = await query<{
    id: number;
    username: string;
    email: string;
    role: string;
    status: string;
    created_at: string;
  }>('SELECT id, username, email, role, status, created_at FROM users WHERE id = $1', [target.id]);
  const updated = updatedResult.rows[0];
  res.json({
    user: {
      id: updated.id,
      username: updated.username,
      email: updated.email,
      role: updated.role,
      status: updated.status,
      createdAt: updated.created_at,
    },
  });
});

// DELETE /api/users/:id — ลบผู้ใช้ (ต้องไม่มีหน้าเอกสารค้างอยู่)
usersRouter.delete('/:id', requireAdmin, async (req, res) => {
  const targetId = Number(req.params.id);
  if (targetId === req.user!.id) {
    res.status(400).json({ error: 'ไม่สามารถลบบัญชีของตนเองได้' });
    return;
  }
  const target = await query('SELECT id FROM users WHERE id = $1', [targetId]);
  if (target.rows.length === 0) {
    res.status(404).json({ error: 'ไม่พบผู้ใช้นี้' });
    return;
  }
  const owned = await query<{ n: string }>('SELECT COUNT(*) AS n FROM pages WHERE owner_id = $1', [targetId]);
  if (Number(owned.rows[0].n) > 0) {
    res.status(409).json({ error: 'ผู้ใช้นี้ยังมีหน้าเอกสารอยู่ กรุณาลบหน้าเอกสารของเขาก่อน' });
    return;
  }
  await query('DELETE FROM users WHERE id = $1', [targetId]);
  res.json({ ok: true });
});
