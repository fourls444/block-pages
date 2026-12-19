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
    case 'checklist':
      return { text: str(src.text, 20000), checked: src.checked === true };
    case 'image':
      return { url: str(src.url, 4000), caption: str(src.caption, 300) };
    case 'code':
      return { text: str(src.text, 50000), language: str(src.language, 30) };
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

  // ตรวจว่าการอ้าง parent ไม่วนกลับมาที่ตัวเอง
  for (const block of seen.values()) {
    const visited = new Set<string>([block.id]);
    let cursor = block.parentId;
    while (cursor !== null) {
      if (visited.has(cursor)) return { ok: false, error: 'โครงสร้าง Block มีการอ้างอิงวนซ้ำ' };
      visited.add(cursor);
      cursor = seen.get(cursor)?.parentId ?? null;
    }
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

export async function saveBlocks(client: PoolClient, pageId: number, blocks: NormalizedBlock[], now: string) {
  await client.query('DELETE FROM blocks WHERE page_id = $1', [pageId]);
  if (blocks.length === 0) return;

  // ส่งทั้งหมดในคำสั่งเดียว: id, parent_id, type, content, position
  const ids = blocks.map((block) => block.id);
  const parentIds = blocks.map((block) => block.parentId);
  const types = blocks.map((block) => block.type);
  const contents = blocks.map((block) => JSON.stringify(block.content));
  const positions = blocks.map((block) => block.position);

  await client.query(
    `INSERT INTO blocks (id, page_id, parent_id, type, content, position, updated_at)
     SELECT * FROM unnest($1::text[], $2::int[], $3::text[], $4::text[], $5::text[], $6::int[])
       AS t(id, page_id, parent_id, type, content, position),
       (SELECT $7::text) AS updated_at`,
    [ids, ids.map(() => pageId), parentIds, types, contents, positions, now],
  );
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
