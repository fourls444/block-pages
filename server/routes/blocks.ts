import { randomUUID } from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import { BLOCK_TYPES, pool, query } from '../db';
import { requireAuth } from '../auth';
import { loadBlocks, requirePage, type BlockRow, type PageRow } from '../access';
import { runTransaction, sanitizeContent, touchPage } from '../blocks-util';

export const blocksRouter = Router();
blocksRouter.use(requireAuth);

async function findBlock(id: string): Promise<BlockRow | undefined> {
  const result = await query<BlockRow>('SELECT * FROM blocks WHERE id = $1', [id]);
  return result.rows[0];
}

/** ตรวจสิทธิ์ของ block ผ่านหน้าของ block นั้น */
async function requireBlockAccess(req: Request, res: Response, id: string) {
  const block = await findBlock(id);
  if (!block) {
    res.status(404).json({ error: 'ไม่พบ Block นี้' });
    return null;
  }
  const pageResult = await query<PageRow>('SELECT * FROM pages WHERE id = $1', [block.page_id]);
  const page = pageResult.rows[0];
  if (!page) {
    res.status(404).json({ error: 'ไม่พบหน้าเอกสารนี้' });
    return null;
  }
  const role =
    req.user!.role === 'super_admin' || page.owner_id === req.user!.id
      ? 'owner'
      : (
          await query<{ role: string }>(
            'SELECT role FROM page_permissions WHERE page_id = $1 AND user_id = $2',
            [page.id, req.user!.id],
          )
        ).rows[0]?.role;
  if (role !== 'owner' && role !== 'editor') {
    res.status(403).json({
      error: role === 'viewer' ? 'สิทธิ์ Viewer อ่านได้อย่างเดียว ไม่สามารถแก้ไขได้' : 'ไม่มีสิทธิ์แก้ไขหน้านี้',
    });
    return null;
  }
  return { block, page };
}

// POST /api/pages/:pageId/blocks — เพิ่ม Block ต่อท้าย (หรือตาม position) ในกลุ่ม Block แม่
blocksRouter.post('/pages/:pageId/blocks', async (req, res) => {
  const access = await requirePage(req, res, ['owner', 'editor']);
  if (!access) return;
  const { page } = access;
  const type = String(req.body?.type ?? 'paragraph');
  if (!BLOCK_TYPES.has(type)) {
    res.status(400).json({ error: `ไม่รองรับ Block ชนิด ${type}` });
    return;
  }
  const parentId = req.body?.parentId ? String(req.body.parentId) : null;
  if (parentId) {
    const parent = await findBlock(parentId);
    if (!parent || parent.page_id !== page.id) {
      res.status(400).json({ error: 'ไม่พบ Block แม่ในหน้านี้' });
      return;
    }
  }

  const now = new Date().toISOString();
  const block = await runTransaction(async (client) => {
    const siblings = await client.query<{ id: string }>(
      'SELECT id FROM blocks WHERE page_id = $1 AND parent_id IS NOT DISTINCT FROM $2 ORDER BY position ASC',
      [page.id, parentId],
    );
    const position =
      req.body?.position !== undefined
        ? Math.min(Math.max(Number(req.body.position) || 0, 0), siblings.rows.length)
        : siblings.rows.length;

    await client.query(
      'UPDATE blocks SET position = position + 1 WHERE page_id = $1 AND parent_id IS NOT DISTINCT FROM $2 AND position >= $3',
      [page.id, parentId, position],
    );
    const id = randomUUID();
    const content = sanitizeContent(type, req.body?.content);
    await client.query(
      'INSERT INTO blocks (id, page_id, parent_id, type, content, position, updated_at) VALUES ($1, $2, $3, $4, $5, $6, $7)',
      [id, page.id, parentId, type, JSON.stringify(content), position, now],
    );
    await touchPage(client, page.id, now);
    return { id, parentId, type, content, position };
  });

  res.status(201).json({ block });
});

// PATCH /api/blocks/:id — แก้ชนิดหรือเนื้อหาของ Block
blocksRouter.patch('/blocks/:id', async (req, res) => {
  const access = await requireBlockAccess(req, res, req.params.id);
  if (!access) return;
  const { block, page } = access;
  const type = req.body?.type !== undefined ? String(req.body.type) : block.type;
  if (!BLOCK_TYPES.has(type)) {
    res.status(400).json({ error: `ไม่รองรับ Block ชนิด ${type}` });
    return;
  }
  let currentContent: Record<string, unknown> = {};
  try {
    currentContent = JSON.parse(block.content);
  } catch {
    currentContent = {};
  }
  const merged = { ...currentContent, ...(req.body?.content ?? {}) };
  const content = sanitizeContent(type, merged);
  const now = new Date().toISOString();
  await query('UPDATE blocks SET type = $1, content = $2, updated_at = $3 WHERE id = $4', [
    type,
    JSON.stringify(content),
    now,
    block.id,
  ]);
  await touchPage(pool, page.id, now);
  res.json({ block: { id: block.id, parentId: block.parent_id, type, content, position: block.position } });
});

// DELETE /api/blocks/:id — ลบ Block พร้อม Block ลูกทั้งหมด
blocksRouter.delete('/blocks/:id', async (req, res) => {
  const access = await requireBlockAccess(req, res, req.params.id);
  if (!access) return;
  const { block, page } = access;

  const result = await query<{ id: string; parent_id: string | null }>(
    'SELECT id, parent_id FROM blocks WHERE page_id = $1',
    [page.id],
  );
  const childrenOf = new Map<string | null, string[]>();
  for (const row of result.rows) {
    const key = row.parent_id;
    if (!childrenOf.has(key)) childrenOf.set(key, []);
    childrenOf.get(key)!.push(row.id);
  }
  const toDelete: string[] = [];
  const stack = [block.id];
  while (stack.length > 0) {
    const id = stack.pop()!;
    toDelete.push(id);
    for (const child of childrenOf.get(id) ?? []) stack.push(child);
  }
  const now = new Date().toISOString();
  await query('DELETE FROM blocks WHERE id = ANY($1::text[])', [toDelete]);
  await touchPage(pool, page.id, now);
  res.json({ ok: true, deletedIds: toDelete });
});

// POST /api/blocks/:id/move — ย้าย Block ไปยังแม่และตำแหน่งใหม่
blocksRouter.post('/blocks/:id/move', async (req, res) => {
  const access = await requireBlockAccess(req, res, req.params.id);
  if (!access) return;
  const { block, page } = access;
  const parentId = req.body?.parentId ? String(req.body.parentId) : null;

  if (parentId === block.id) {
    res.status(400).json({ error: 'ไม่สามารถย้าย Block ไปเป็นลูกของตัวเองได้' });
    return;
  }

  const now = new Date().toISOString();
  const outcome = await runTransaction<'ok' | 'bad_parent' | 'bad_cycle' | 'not_found'>(async (client) => {
    // ล็อก Block ทั้งหน้าชั่วคราวเพื่อคำนวณตำแหน่งได้แม่นยำ
    const allResult = await client.query<{ id: string; parent_id: string | null; position: number }>(
      'SELECT id, parent_id, position FROM blocks WHERE page_id = $1 FOR UPDATE',
      [page.id],
    );
    const rows = allResult.rows;
    const target = rows.find((row) => row.id === block.id);
    if (!target) return 'not_found';

    if (parentId) {
      if (!rows.some((row) => row.id === parentId)) return 'bad_parent';
    }

    if (parentId) {
      // กันย้ายไปไว้ใต้ Block ลูกของตัวเอง
      const parentOf = new Map(rows.map((row) => [row.id, row.parent_id]));
      let cursor: string | null = parentId;
      while (cursor !== null) {
        if (cursor === block.id) return 'bad_cycle';
        cursor = parentOf.get(cursor) ?? null;
      }
    }

    await client.query(
      'UPDATE blocks SET position = position - 1 WHERE page_id = $1 AND parent_id IS NOT DISTINCT FROM $2 AND position > $3',
      [page.id, target.parent_id, target.position],
    );
    const targetCount = rows.filter(
      (row) => row.parent_id === parentId && row.id !== block.id,
    ).length;
    const position = Math.min(Math.max(Number(req.body?.position ?? targetCount) || 0, 0), targetCount);
    await client.query(
      'UPDATE blocks SET position = position + 1 WHERE page_id = $1 AND parent_id IS NOT DISTINCT FROM $2 AND position >= $3 AND id <> $4',
      [page.id, parentId, position, block.id],
    );
    await client.query('UPDATE blocks SET parent_id = $1, position = $2, updated_at = $3 WHERE id = $4', [
      parentId,
      position,
      now,
      block.id,
    ]);
    await touchPage(client, page.id, now);
    return 'ok';
  });

  if (outcome === 'not_found') {
    res.status(404).json({ error: 'ไม่พบ Block นี้' });
    return;
  }
  if (outcome === 'bad_parent') {
    res.status(400).json({ error: 'ไม่พบ Block แม่ในหน้านี้' });
    return;
  }
  if (outcome === 'bad_cycle') {
    res.status(400).json({ error: 'ไม่สามารถย้าย Block ไปไว้ใน Block ลูกของตัวเองได้' });
    return;
  }
  res.json({ ok: true, blocks: await loadBlocks(page.id) });
});
