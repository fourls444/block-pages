import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { query } from '../db';
import { requireAuth } from '../auth';

export const uploadsRouter = Router();

const MAX_BYTES = 2 * 1024 * 1024; // 2 MB ต่อรูป

// POST /api/uploads — รับรูปเป็น data URL แล้วเก็บในฐานข้อมูล คืน URL สำหรับใส่ใน Block รูปภาพ
uploadsRouter.post('/', requireAuth, async (req, res) => {
  const dataUrl = String(req.body?.dataUrl ?? '');
  const match = /^data:(image\/(?:png|jpeg|webp|gif));base64,(.+)$/s.exec(dataUrl);
  if (!match) {
    res.status(400).json({ error: 'รองรับเฉพาะไฟล์รูป PNG, JPEG, WebP หรือ GIF' });
    return;
  }
  const mime = match[1];
  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length === 0) {
    res.status(400).json({ error: 'ไฟล์รูปว่างเปล่า' });
    return;
  }
  if (buffer.length > MAX_BYTES) {
    res.status(400).json({ error: 'รูปต้องมีขนาดไม่เกิน 2 MB' });
    return;
  }
  const id = randomUUID();
  await query('INSERT INTO uploads (id, mime, data, created_at) VALUES ($1, $2, $3, $4)', [
    id,
    mime,
    buffer,
    new Date().toISOString(),
  ]);
  res.status(201).json({ url: `/api/uploads/${id}` });
});

// GET /api/uploads/:id — เสิร์ฟรูป (ต้องเข้าถึงได้จากหน้าสาธารณะด้วย)
uploadsRouter.get('/:id', async (req, res) => {
  const result = await query<{ mime: string; data: Buffer }>(
    'SELECT mime, data FROM uploads WHERE id = $1',
    [String(req.params.id)],
  );
  const row = result.rows[0];
  if (!row) {
    res.status(404).json({ error: 'ไม่พบรูปภาพ' });
    return;
  }
  res.setHeader('Content-Type', row.mime);
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.send(row.data);
});
