import { isDeepStrictEqual } from 'node:util';
import { validDepth } from '../src/utils/depth';
import { loadBlocks } from './access';
import type { PoolClient } from 'pg';
import { BLOCK_TYPES, pool } from './db';

export interface NormalizedBlock {
  id: string;
  parentId: string | null;
  type: string;
  content: Record<string, unknown>;
  position: number;
}

/** เก็บเฉพาะ field ที่แต่ละชนิด Block ใช้ และจำกัดความยาว */
export function sanitizeContent(type: string, raw: unknown): Record<string, unknown> {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const str = (value: unknown, max: number) => (typeof value === 'string' ? value.slice(0, max) : '');
  switch (type) {
    case 'paragraph':
      return { text: str(src.text, 50000) };
    case 'checklist':
      return { text: str(src.text, 20000), checked: src.checked === true };
    case 'image':
      return { url: str(src.url, 4000), caption: str(src.caption, 300) };
    default:
      return { text: str(src.text, 20000) };
  }
}

/** ตรวจโครงสร้าง Block ทั้งหน้า: id ไม่ซ้ำ, แม่ต้องมีอยู่, ไม่มี loop, กำหนด position ตามลำดับ */
export function normalizeBlockList(
  input: unknown,
): { ok: true; blocks: NormalizedBlock[] } | { ok: false; error: string } {
  if (!Array.isArray(input)) return { ok: false, error: 'blocks ต้องเป็นรายการ' };
  if (input.length > 500) return { ok: false, error: 'มี Block เกิน 500 รายการ' };

  const seen = new Map<
    string,
    { id: string; parentId: string | null; type: string; content: Record<string, unknown> }
  >();

  for (const item of input) {
    if (!item || typeof item !== 'object') return { ok: false, error: 'ข้อมูล Block ไม่ถูกต้อง' };
    const raw = item as Record<string, unknown>;
    const id = typeof raw.id === 'string' ? raw.id.trim() : '';
    if (!id || id.length > 64) return { ok: false, error: 'รหัส Block ไม่ถูกต้อง' };
    if (seen.has(id)) return { ok: false, error: 'มีรหัส Block ซ้ำกัน' };
    const type = typeof raw.type === 'string' ? raw.type : '';
    if (!BLOCK_TYPES.has(type)) return { ok: false, error: `ไม่รองรับ Block ชนิด ${type}` };
    const parentId =
      raw.parentId === null || raw.parentId === undefined ? null : String(raw.parentId);
    seen.set(id, { id, parentId, type, content: sanitizeContent(type, raw.content) });
  }

  for (const block of seen.values()) {
    if (block.parentId !== null && !seen.has(block.parentId)) {
      return { ok: false, error: 'ไม่พบ Block แม่ในรายการ' };
    }
  }

  if (!validDepth([...seen.values()])) {
    return { ok: false, error: 'ห้ามย้ายบล็อกเข้าหาลูกของตัวเองหรือซ้อนเกิน 3 ชั้น' };
  }

  const counters = new Map<string, number>();
  const blocks: NormalizedBlock[] = [];
  for (const block of seen.values()) {
    const key = block.parentId ?? '__root__';
    const position = counters.get(key) ?? 0;
    counters.set(key, position + 1);
    blocks.push({ ...block, position });
  }
  return { ok: true, blocks };
}

// ทุกเส้นทางเขียนข้อมูลต้องล็อกแถว pages ก่อนเรียกฟังก์ชันนี้
export async function saveBlocks(client: PoolClient, pageId: number, blocks: NormalizedBlock[],
  now: string, author: string, nextVersion: number) {
  const old = new Map((await loadBlocks(pageId, client)).map(b => [b.id, b]));
  const added = blocks.filter(b => !old.has(b.id)).map(b => b.id);
  if (added.length) {
    const duplicates = await client.query('SELECT 1 FROM blocks WHERE id = ANY($1::text[]) LIMIT 1', [added]);
    if (duplicates.rowCount) return false;
  }
  const parents = new Map(blocks.map(b => [b.id, b.type]));
  const rows = blocks.map(b => {
    const prev = old.get(b.id);
    // รองรับเอกสารเก่าที่มีลูกอยู่แล้ว แต่เพิ่มลูกใหม่ได้เฉพาะใน Toggle
    if (b.parentId && parents.get(b.parentId) !== 'toggle' &&
        (prev?.parentId !== b.parentId || old.get(b.parentId)?.type === 'toggle')) {
      return null;
    }
    if (b.type === 'post') {
      const post = prev?.type === 'post' ? prev.content : {};
      b.content.author = post.author ?? author;
      b.content.createdAt = post.createdAt ?? now;
    }
    const changed = !prev || prev.type !== b.type || prev.parentId !== b.parentId ||
      prev.position !== b.position || !isDeepStrictEqual(prev.content, b.content);
    return { ...b, version: changed ? nextVersion : prev.version, changed };
  });
  if (rows.includes(null)) return false;
  await client.query('DELETE FROM blocks WHERE page_id=$1 AND NOT (id = ANY($2::text[]))',
    [pageId, blocks.map(b => b.id)]);
  const changes = rows.filter(row => row?.changed);
  if (changes.length) {
    await client.query(
      `INSERT INTO blocks (id,page_id,parent_id,type,content,position,version,updated_at)
       SELECT id,$1,"parentId",type,content,position,version,$2
       FROM jsonb_to_recordset($3::jsonb) AS r(id text,"parentId" text,type text,content text,position int,version int)
       ON CONFLICT (id) DO UPDATE SET parent_id=EXCLUDED.parent_id,type=EXCLUDED.type,
         content=EXCLUDED.content,position=EXCLUDED.position,version=EXCLUDED.version,updated_at=EXCLUDED.updated_at
       WHERE blocks.page_id=EXCLUDED.page_id`,
      [pageId, now, JSON.stringify(changes)],
    );
  }
  return true;
}

export async function touchPage(
  db: { query: (text: string, params?: unknown[]) => Promise<unknown> },
  pageId: number,
  now: string,
) {
  await db.query('UPDATE pages SET version = version + 1, updated_at = $1 WHERE id = $2', [now, pageId]);
}

export async function runTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
