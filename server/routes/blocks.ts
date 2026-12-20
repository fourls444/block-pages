import { randomUUID } from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import { query } from '../db';
import { requireAuth } from '../auth';
import { loadBlocks, requirePage, type BlockRow, type PageRow } from '../access';
import { normalizeBlockList, runTransaction, saveBlocks, touchPage } from '../blocks-util';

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

type Operation = 'add' | 'edit' | 'move' | 'delete';

// ใช้กฎเดียวกับการบันทึกทั้งหน้า ทั้งการตรวจชั้น การย้าย และการกำหนดผู้เขียน
function changeBlock(operation: Operation) {
  return async (req: Request, res: Response) => {
    const adding = operation === 'add';
    const id = adding ? randomUUID() : String(req.params.id);
    const access = adding
      ? await requirePage(req, res, ['owner', 'editor'])
      : await requireBlockAccess(req, res, id);
    if (!access) return;
    const pageId = access.page.id;
    const body = req.body ?? {};
    const result = await runTransaction(async client => {
      const page = (await client.query<PageRow>('SELECT * FROM pages WHERE id=$1 FOR UPDATE', [pageId])).rows[0];
      const missing = { status: 404, data: { error: 'ไม่พบบล็อกหรือเอกสาร' } };
      if (!page) return missing;
      const blocks = await loadBlocks(pageId, client);
      const current = blocks.find(b => b.id === id);
      if (!adding && !current) return missing;
      if (current && (operation !== 'delete' || body.version !== undefined) && current.version !== body.version) {
        return { status: 409, data: { error: 'บล็อกนี้ถูกแก้ไขจากที่อื่นแล้ว', version: page.version,
          title: page.title, updatedAt: page.updated_at, blocks, block: current } };
      }

      const deleted = new Set<string>();
      if (operation === 'delete') {
        deleted.add(id);
        for (const parent of deleted) {
          for (const b of blocks) if (b.parentId === parent) deleted.add(b.id);
        }
      } else if (operation === 'edit' && current) {
        current.type = body.type ?? current.type;
        current.content = { ...current.content, ...body.content };
      } else {
        const parentId = body.parent_id ?? body.parentId ?? null;
        const target = current ?? { id, type: body.type ?? 'paragraph', content: body.content ?? {},
          position: 0, parentId, version: 1 };
        if (current) blocks.splice(blocks.indexOf(current), 1);
        target.parentId = parentId;
        const siblings = blocks.filter(b => b.parentId === parentId);
        let index = Number.isInteger(body.position) ? Math.max(0, body.position) : siblings.length;
        const after = body.after_id ?? body.afterId;
        if (after != null) {
          index = siblings.findIndex(b => b.id === after) + 1;
          if (!index) return { status: 400, data: { error: 'ไม่พบตำแหน่งที่ต้องการ' } };
        } else if ('after_id' in body || 'afterId' in body) index = 0;
        blocks.splice(siblings[index] ? blocks.indexOf(siblings[index]) : blocks.length, 0, target);
      }
      const normalized = normalizeBlockList(blocks.filter(b => !deleted.has(b.id)));
      if (!normalized.ok) return { status: 400, data: { error: normalized.error } };
      const now = new Date().toISOString();
      const version = page.version + 1;
      const valid = await saveBlocks(client, pageId, normalized.blocks, now, req.user!.username, version);
      if (!valid) return { status: 400, data: { error: 'เพิ่มบล็อกลูกได้เฉพาะใน Toggle' } };
      await touchPage(client, pageId, now);
      const saved = await loadBlocks(pageId, client);
      return { status: adding ? 201 : 200, data: { ok: true, block: saved.find(b => b.id === id),
        blocks: saved, deletedIds: [...deleted], version, updatedAt: now, title: page.title } };
    });
    res.status(result.status).json(result.data);
  };
}

blocksRouter.post('/pages/:pageId/blocks', changeBlock('add'));
blocksRouter.patch('/blocks/:id', changeBlock('edit'));
blocksRouter.delete('/blocks/:id', changeBlock('delete'));
blocksRouter.post('/blocks/:id/move', changeBlock('move'));
