import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type NextFunction, type Request, type Response } from 'express';
import { initDb, pool } from './db';
import { attachUser } from './auth';
import { authRouter } from './routes/auth';
import { pagesRouter } from './routes/pages';
import { blocksRouter } from './routes/blocks';
import { usersRouter } from './routes/users';
import { publicRouter } from './routes/public';
import { uploadsRouter } from './routes/uploads';

const here = path.dirname(fileURLToPath(import.meta.url));
const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '4mb' }));

const delayMs = Math.max(0, Number(process.env.API_DELAY_MS ?? 120));

// ทุกเส้นทาง /api: อ่าน session จาก cookie และจำลองความหน่วงเล็กน้อยให้เห็น Loading state
app.use('/api', (req: Request, res: Response, next: NextFunction) => {
  attachUser(req, res, () => {
    if (delayMs > 0) setTimeout(next, delayMs);
    else next();
  });
});

app.use('/api/auth', authRouter);
app.use('/api/pages', pagesRouter);
app.use('/api/users', usersRouter);
app.use('/api/public', publicRouter);
app.use('/api/uploads', uploadsRouter);
// blocksRouter ครอบ /api/pages/:pageId/blocks และ /api/blocks/:id จึงต้องอยู่ท้ายสุด
app.use('/api', blocksRouter);

app.use('/api', (_req: Request, res: Response) => {
  res.status(404).json({ error: 'ไม่พบ API นี้' });
});

// เสิร์ฟหน้าเว็บที่ build แล้ว (dist) และคืน index.html ให้ทุก route ของ React Router
const distDir = path.join(here, '..', 'dist');
if (existsSync(distDir)) {
  app.use(express.static(distDir));
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (req.method !== 'GET' || req.path.startsWith('/api')) {
      next();
      return;
    }
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  console.error(err);
  res.status(500).json({ error: 'เกิดข้อผิดพลาดภายในเซิร์ฟเวอร์' });
});

// PORT=0 หรือค่าไม่ถูกต้องให้ใช้ 4000 (บาง environment ตั้ง PORT=0 ไว้)
const parsedPort = Number(process.env.PORT);
const port = Number.isInteger(parsedPort) && parsedPort > 0 ? parsedPort : 4000;
// บน hosting (NODE_ENV=production) ต้องรับคำขอจากภายนอก จึงผูกกับ 0.0.0.0; ในเครื่องผูกกับ 127.0.0.1
const host = process.env.HOST || (process.env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1');

await initDb();

const server = app.listen(port, host, () => {
  console.log(`Block Pages API พร้อมใช้งานที่ http://${host}:${port}`);
});

// ปิด connection pool เมื่อ process ถูกหยุด (Render ส่ง SIGTERM ตอน deploy/หลับ)
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.on(signal, () => {
    server.close(() => {
      pool.end().finally(() => process.exit(0));
    });
  });
}
