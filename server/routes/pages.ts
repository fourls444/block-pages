import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { query } from '../db';
import { requireAuth } from '../auth';
import {
  getPageRow,
  loadBlocks,
  pageMeta,
  requirePage,
  uniqueSlug,
  slugify,
  type PageRow,
} from '../access';
import { normalizeBlockList, runTransaction, saveBlocks } from '../blocks-util';

export const pagesRouter = Router();
pagesRouter.use(requireAuth);

async function loadShares(pageId: number) {
  const result = await query<{ userid: number; username: string; email: string; role: string }>(
    `SELECT pp.user_id AS userid, u.username, u.email, pp.role
     FROM page_permissions pp JOIN users u ON u.id = pp.user_id
     WHERE pp.page_id = $1 ORDER BY u.username ASC`,
    [pageId],
  );
  return result.rows.map((row) => ({
    userId: row.userid,
    username: row.username,
    email: row.email,
    role: row.role,
  }));
}

async function loadPageWithOwner(pageId: number): Promise<PageRow> {
  const result = await query<PageRow>(
    'SELECT p.*, u.username AS owner_name FROM pages p JOIN users u ON u.id = p.owner_id WHERE p.id = $1',
    [pageId],
  );
  return result.rows[0];
}

// GET /api/pages?search=&limit=&skip= — รายการหน้าที่ผู้ใช้เห็นได้ (ของตัวเอง + ที่ถูกแชร์ + ทั้งหมดสำหรับ Super Admin)
pagesRouter.get('/', async (req, res) => {
  const user = req.user!;
  const search = String(req.query.search ?? '').trim().toLowerCase();
  const limit = Math.min(Math.max(Number.parseInt(String(req.query.limit ?? '8'), 10) || 8, 1), 50);
  const skip = Math.max(Number.parseInt(String(req.query.skip ?? '0'), 10) || 0, 0);

  // กรองและแบ่งหน้าที่ฐานข้อมูล ไม่ต้องดึงทุกเอกสารเข้า Node.js
  const result = await query<PageRow & { page_role: 'owner' | 'editor' | 'viewer'; total: number }>(
    `SELECT p.*, u.username AS owner_name, count(*) OVER()::int AS total,
      CASE WHEN p.owner_id = $1 OR $2 = 'super_admin' THEN 'owner' ELSE pp.role END AS page_role
     FROM pages p
     JOIN users u ON u.id = p.owner_id
     LEFT JOIN page_permissions pp ON pp.page_id = p.id AND pp.user_id = $1
     WHERE (p.owner_id = $1 OR $2 = 'super_admin' OR pp.user_id IS NOT NULL)
       AND strpos(lower(p.title), $3) > 0
     ORDER BY p.updated_at DESC, p.id DESC LIMIT $4 OFFSET $5`,
    [user.id, user.role, search, limit, skip],
  );
  const items = result.rows.map(row => pageMeta(row, row.page_role));
  res.json({ items, total: result.rows[0]?.total ?? 0, skip, limit });
});

// POST /api/pages — สร้างหน้าใหม่พร้อม Block ข้อความว่างหนึ่งรายการ
pagesRouter.post('/', async (req, res) => {
  const user = req.user!;
  const title = String(req.body?.title ?? '').trim();
  if (!title) {
    res.status(400).json({ error: 'กรุณากรอกชื่อหน้า', fieldErrors: { title: 'กรุณากรอกชื่อหน้า' } });
    return;
  }
  if (title.length > 120) {
    res.status(400).json({ error: 'ชื่อหน้ายาวเกิน 120 ตัวอักษร', fieldErrors: { title: 'ยาวได้ไม่เกิน 120 ตัวอักษร' } });
    return;
  }

  const now = new Date().toISOString();
  const slug = await uniqueSlug(slugify(title) || 'page');
  const inserted = await query<{ id: number }>(
    'INSERT INTO pages (title, slug, owner_id, published, version, created_at, updated_at) VALUES ($1, $2, $3, 0, 1, $4, $5) RETURNING id',
    [title, slug, user.id, now, now],
  );
  const pageId = inserted.rows[0].id;

  await query(
    'INSERT INTO blocks (id, page_id, parent_id, type, content, position, updated_at) VALUES ($1, $2, NULL, $3, $4, 0, $5)',
    [randomUUID(), pageId, 'paragraph', JSON.stringify({ text: '' }), now],
  );

  const page = await getPageRow(pageId);
  res.status(201).json({ page: pageMeta({ ...page!, owner_name: user.username }, 'owner') });
});

// GET /api/pages/:id — รายละเอียดหน้าพร้อม Block และรายชื่อผู้รับแชร์ (เฉพาะเจ้าของ)
pagesRouter.get('/:id', async (req, res) => {
  const access = await requirePage(req, res);
  if (!access) return;
  const { page, role } = access;
  const withOwner = await loadPageWithOwner(page.id);

  res.json({
    page: pageMeta(withOwner, role),
    blocks: await loadBlocks(page.id),
    shares: role === 'owner' ? await loadShares(page.id) : [],
  });
});

// PATCH /api/pages/:id — บันทึกเนื้อหา (พร้อมตรวจ version 409), เปลี่ยนชื่อ, slug และ Publish
pagesRouter.patch('/:id', async (req, res) => {
  const access = await requirePage(req, res, ['owner', 'editor']);
  if (!access) return;
  const { page, role } = access;
  const isOwner = role === 'owner';
  const body = req.body ?? {};

  if ((body.published !== undefined || body.slug !== undefined) && !isOwner) {
    res.status(403).json({ error: 'เฉพาะเจ้าของหน้าเท่านั้นที่เผยแพร่หรือเปลี่ยนลิงก์ได้' });
    return;
  }

  const fieldErrors: Record<string, string> = {};
  let newTitle: string | undefined;
  if (body.title !== undefined) {
    newTitle = String(body.title).trim();
    if (!newTitle) fieldErrors.title = 'ชื่อหน้าห้ามเว้นว่าง';
    else if (newTitle.length > 120) fieldErrors.title = 'ยาวได้ไม่เกิน 120 ตัวอักษร';
  }

  let newSlug: string | undefined;
  if (body.slug !== undefined) {
    newSlug = String(body.slug).trim().toLowerCase();
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(newSlug) || newSlug.length < 3 || newSlug.length > 60) {
      fieldErrors.slug = 'slug ใช้ a-z 0-9 และ - ยาว 3–60 ตัว';
    } else {
      const conflict = await query('SELECT id FROM pages WHERE slug = $1 AND id <> $2', [newSlug, page.id]);
      if (conflict.rows.length > 0) fieldErrors.slug = 'slug นี้ถูกใช้งานแล้ว';
    }
  }

  const newPublished = body.published !== undefined ? (body.published ? 1 : 0) : undefined;

  if (Object.keys(fieldErrors).length > 0) {
    res.status(400).json({ error: 'ข้อมูลไม่ถูกต้อง', fieldErrors });
    return;
  }

  const now = new Date().toISOString();

  // โหมดบันทึกเนื้อหา: ต้องส่ง version ของหน้าที่โหลดมา ถ้าไม่ตรงตอบ 409 โดยไม่เขียนทับ
  if (body.blocks !== undefined) {
    const version = Number(body.version);
    if (!Number.isInteger(version)) {
      res.status(400).json({ error: 'ต้องระบุ version ของหน้า' });
      return;
    }

    const normalized = normalizeBlockList(body.blocks);
    if (!normalized.ok) {
      res.status(400).json({ error: normalized.error });
      return;
    }

    const result = await runTransaction(async (client) => {
      // ล็อกแถวหน้าระหว่างตรวจ version และบันทึก กันการบันทึกทับซ้อน
      const currentResult = await client.query<PageRow>('SELECT * FROM pages WHERE id = $1 FOR UPDATE', [page.id]);
      const current = currentResult.rows[0];
      if (!current) return { status: 'missing' as const };
      if (current.version !== version) return { status: 'conflict' as const, current };

      const nextTitle = newTitle ?? current.title;
      const nextSlug = newSlug ?? current.slug;
      const nextPublished = newPublished ?? current.published;
      const nextVersion = current.version + 1;
      const valid = await saveBlocks(client, page.id, normalized.blocks, now, req.user!.username, nextVersion);
      if (!valid) return { status: 'invalid' as const };

      await client.query(
        'UPDATE pages SET title = $1, slug = $2, published = $3, version = $4, updated_at = $5 WHERE id = $6',
        [nextTitle, nextSlug, nextPublished, nextVersion, now, page.id],
      );
      const updated = await client.query<PageRow>('SELECT * FROM pages WHERE id=$1', [page.id]);
      return { status: 'ok' as const, page: updated.rows[0], blocks: await loadBlocks(page.id, client) };
    });

    if (result.status === 'invalid') {
      res.status(400).json({ error: 'เพิ่มบล็อกลูกได้เฉพาะใน Toggle' });
      return;
    }
    if (result.status === 'missing') {
      res.status(404).json({ error: 'ไม่พบหน้าเอกสารนี้' });
      return;
    }
    if (result.status === 'conflict') {
      const current = result.current;
      res.status(409).json({
        error: 'หน้านี้ถูกแก้ไขจากที่อื่นแล้ว ข้อมูลของคุณยังไม่ถูกบันทึก',
        code: 'CONFLICT',
        title: current.title,
        version: current.version,
        updatedAt: current.updated_at,
        blocks: await loadBlocks(page.id),
      });
      return;
    }

    res.json({ page: pageMeta({ ...result.page, owner_name: page.owner_name }, role), blocks: result.blocks });
    return;
  }

  // โหมดแก้ข้อมูลหน้าเพียงอย่างเดียว (ไม่แตะเนื้อหา)
  if (newTitle === undefined && newSlug === undefined && newPublished === undefined) {
    res.status(400).json({ error: 'ไม่มีข้อมูลที่จะอัปเดต' });
    return;
  }
  await query(
    `UPDATE pages SET title = COALESCE($1, title), slug = COALESCE($2, slug),
       published = COALESCE($3, published), version = version + CASE WHEN $1::text IS NULL THEN 0 ELSE 1 END, updated_at = $4 WHERE id = $5`,
    [newTitle ?? null, newSlug ?? null, newPublished ?? null, now, page.id],
  );

  const updated = await loadPageWithOwner(page.id);
  res.json({ page: pageMeta(updated, role), shares: isOwner ? await loadShares(page.id) : [] });
});

// DELETE /api/pages/:id — เฉพาะเจ้าของหรือ Super Admin
pagesRouter.delete('/:id', async (req, res) => {
  const access = await requirePage(req, res, ['owner']);
  if (!access) return;
  await query('DELETE FROM pages WHERE id = $1', [access.page.id]);
  res.json({ ok: true });
});

// POST /api/pages/:id/share — แชร์หน้าให้ผู้ใช้อื่นเป็น editor หรือ viewer (role = 'remove' เพื่อยกเลิก)
pagesRouter.post('/:id/share', async (req, res) => {
  const access = await requirePage(req, res, ['owner']);
  if (!access) return;
  const { page } = access;
  const userId = Number(req.body?.userId);
  const role = String(req.body?.role ?? '');

  if (!Number.isInteger(userId) || userId <= 0) {
    res.status(400).json({ error: 'กรุณาเลือกผู้ใช้' });
    return;
  }
  if (!['editor', 'viewer', 'remove'].includes(role)) {
    res.status(400).json({ error: 'สิทธิ์ต้องเป็น editor หรือ viewer' });
    return;
  }
  const targetResult = await query<{ id: number; status: string }>('SELECT id, status FROM users WHERE id = $1', [userId]);
  const target = targetResult.rows[0];
  if (!target) {
    res.status(404).json({ error: 'ไม่พบผู้ใช้นี้' });
    return;
  }
  if (target.id === page.owner_id) {
    res.status(400).json({ error: 'เจ้าของหน้ามีสิทธิ์แก้ไขอยู่แล้ว' });
    return;
  }
  if (role !== 'remove' && target.status !== 'active') {
    res.status(400).json({ error: 'แชร์ได้เฉพาะบัญชีที่เปิดใช้งานแล้ว' });
    return;
  }

  if (role === 'remove') {
    await query('DELETE FROM page_permissions WHERE page_id = $1 AND user_id = $2', [page.id, userId]);
  } else {
    await query(
      `INSERT INTO page_permissions (page_id, user_id, role) VALUES ($1, $2, $3)
       ON CONFLICT (page_id, user_id) DO UPDATE SET role = EXCLUDED.role`,
      [page.id, userId, role],
    );
  }

  res.json({ shares: await loadShares(page.id) });
});
