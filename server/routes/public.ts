import { Router } from 'express';
import { query } from '../db';
import { loadBlocks, type PageRow } from '../access';

export const publicRouter = Router();

// GET /api/public/:slug — เปิดหน้าสาธารณะได้โดยไม่ต้อง Login (เฉพาะหน้าที่ Publish แล้ว)
publicRouter.get('/:slug', async (req, res) => {
  const slug = String(req.params.slug);
  const result = await query<PageRow>('SELECT * FROM pages WHERE slug = $1 AND published = 1', [slug]);
  const page = result.rows[0];
  if (!page) {
    res.status(404).json({ error: 'ไม่พบหน้าเอกสารนี้ หรือยังไม่ได้เผยแพร่' });
    return;
  }
  res.json({
    page: {
      title: page.title,
      slug: page.slug,
      updatedAt: page.updated_at,
    },
    blocks: await loadBlocks(page.id),
  });
});
