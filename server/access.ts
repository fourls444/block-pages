import type { Request, Response } from 'express';
import { query, pool } from './db';

export type PageRole = 'owner' | 'editor' | 'viewer';

export interface PageRow {
  id: number;
  title: string;
  slug: string;
  owner_id: number;
  published: number;
  version: number;
  created_at: string;
  updated_at: string;
  owner_name?: string;
}

export interface BlockRow {
  version: number;
  id: string;
  page_id: number;
  parent_id: string | null;
  type: string;
  content: string;
  position: number;
  updated_at: string;
}

export async function getPageRow(id: number): Promise<PageRow | undefined> {
  const result = await query<PageRow>('SELECT * FROM pages WHERE id = $1', [id]);
  return result.rows[0];
}

/** บทบาทของผู้ใช้ต่อหน้า: เจ้าของ/Super Admin เป็น owner, ผู้รับแชร์เป็น editor หรือ viewer */
export async function resolvePageRole(page: PageRow, user: { id: number; role: string }): Promise<PageRole | null> {
  if (user.role === 'super_admin' || page.owner_id === user.id) return 'owner';
  const result = await query<{ role: 'editor' | 'viewer' }>(
    'SELECT role FROM page_permissions WHERE page_id = $1 AND user_id = $2',
    [page.id, user.id],
  );
  const perm = result.rows[0];
  return perm ? perm.role : null;
}

/**
 * ตรวจสิทธิ์เข้าถึงหน้า ถ้าไม่มีสิทธิ์จะส่ง response เองและคืน null
 */
export async function requirePage(
  req: Request,
  res: Response,
  allowed: PageRole[] = ['owner', 'editor', 'viewer'],
): Promise<{ page: PageRow; role: PageRole } | null> {
  const id = Number(req.params.id ?? req.params.pageId);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'รหัสหน้าไม่ถูกต้อง' });
    return null;
  }
  const page = await getPageRow(id);
  if (!page) {
    res.status(404).json({ error: 'ไม่พบหน้าเอกสารนี้' });
    return null;
  }
  const role = await resolvePageRole(page, req.user!);
  if (!role) {
    res.status(403).json({ error: 'คุณไม่มีสิทธิ์เข้าถึงหน้านี้' });
    return null;
  }
  if (!allowed.includes(role)) {
    res.status(403).json({
      error: role === 'viewer' ? 'สิทธิ์ Viewer อ่านได้อย่างเดียว ไม่สามารถแก้ไขได้' : 'ไม่มีสิทธิ์ทำรายการนี้',
    });
    return null;
  }
  return { page, role };
}

export async function loadBlocks(pageId: number, db: import('./db').Queryable = pool) {
  const result = await db.query<BlockRow>('SELECT * FROM blocks WHERE page_id = $1 ORDER BY position ASC', [pageId]);
  return result.rows
    .map((row) => ({
      id: row.id,
      version: row.version,
      parentId: row.parent_id,
      // แสดงข้อความจากเอกสารรุ่นเดิมโดยไม่ลบเนื้อหา
      type: ['quote', 'code'].includes(row.type) ? 'paragraph' : row.type,
      content: safeParse(row.content),
      position: row.position,
    }))
    .sort((a, b) => a.position - b.position);
}

export function safeParse(text: string): Record<string, unknown> {
  try {
    const value = JSON.parse(text);
    return value && typeof value === 'object' ? value : {};
  } catch {
    return {};
  }
}

export function pageMeta(page: PageRow, role?: PageRole) {
  return {
    id: page.id,
    title: page.title,
    slug: page.slug,
    ownerId: page.owner_id,
    ownerName: page.owner_name ?? '',
    published: !!page.published,
    version: page.version,
    createdAt: page.created_at,
    updatedAt: page.updated_at,
    role,
  };
}

export function slugify(title: string): string {
  return title
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 50);
}

export async function uniqueSlug(base: string): Promise<string> {
  const root = base || 'page';
  let candidate = root;
  let n = 2;
  for (;;) {
    const existing = await query('SELECT id FROM pages WHERE slug = $1', [candidate]);
    if (existing.rows.length === 0) return candidate;
    candidate = `${root}-${n++}`;
  }
}
