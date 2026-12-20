import { randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import pg from 'pg';

const { Pool } = pg;

if (process.env.NODE_ENV !== 'production' && !process.env.DATABASE_URL) {
  try { process.loadEnvFile(); } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
}
const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error('ไม่พบ DATABASE_URL กรุณาตั้งค่าเป็น connection string ของ PostgreSQL');
}

/** ใช้ SSL เมื่อ connection string ระบุ sslmode (เช่น Render/Neon ภายนอก) */
function sslConfig(url: string) {
  try {
    const mode = new URL(url).searchParams.get('sslmode');
    if (!mode || mode === 'disable') return undefined;
    return { rejectUnauthorized: false };
  } catch {
    return undefined;
  }
}

export const pool = new Pool({
  connectionString,
  ssl: sslConfig(connectionString),
  max: Math.max(1, Number(process.env.DB_POOL_MAX || 5)),
});

export type Queryable = Pick<pg.Pool, 'query'>;

export async function query<T extends pg.QueryResultRow = pg.QueryResultRow>(
  text: string,
  params: unknown[] = [],
) {
  return pool.query<T>(text, params);
}

export interface DbUser {
  id: number;
  username: string;
  email: string;
  password_hash: string;
  role: 'super_admin' | 'general_user';
  status: 'pending' | 'active' | 'disabled';
  created_at: string;
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, hex] = stored.split(':');
  if (!salt || !hex) return false;
  const expected = Buffer.from(hex, 'hex');
  const actual = scryptSync(password, salt, 64);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

/** ตรวจ type ของ block ที่รับได้ */
export const BLOCK_TYPES = new Set([
  'paragraph',
  'post',
  'toggle',
  'heading1',
  'heading2',
  'heading3',
  'checklist',
  'image',
]);

export function createBlockRow(content: Record<string, unknown>) {
  return {
    id: randomUUID(),
    type: 'paragraph',
    content: JSON.stringify(content),
  };
}

async function createSchema() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      username TEXT NOT NULL,
      email TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'general_user' CHECK (role IN ('super_admin', 'general_user')),
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'disabled')),
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at BIGINT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS pages (
      id SERIAL PRIMARY KEY,
      title TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      owner_id INTEGER NOT NULL REFERENCES users(id),
      published INTEGER NOT NULL DEFAULT 0,
      version INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS page_permissions (
      page_id INTEGER NOT NULL REFERENCES pages(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      role TEXT NOT NULL CHECK (role IN ('editor', 'viewer')),
      PRIMARY KEY (page_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS blocks (
      id TEXT PRIMARY KEY,
      page_id INTEGER NOT NULL REFERENCES pages(id) ON DELETE CASCADE,
      parent_id TEXT,
      type TEXT NOT NULL,
      content TEXT NOT NULL DEFAULT '{}',
      position INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS uploads (
      id TEXT PRIMARY KEY,
      mime TEXT NOT NULL,
      data BYTEA NOT NULL,
      created_at TEXT NOT NULL
    );
  `);
  await pool.query('ALTER TABLE blocks ADD COLUMN IF NOT EXISTS version INTEGER NOT NULL DEFAULT 1');
  // ชื่อผู้ใช้และอีเมลไม่สนตัวพิมพ์เล็ก/ใหญ่
  await pool.query('CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username_lower ON users (lower(username));');
  await pool.query('CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lower ON users (lower(email));');
  await pool.query('CREATE INDEX IF NOT EXISTS idx_blocks_page ON blocks (page_id);');
}

// อัปเดตเฉพาะชุดเดิมที่ยังใช้รหัสตั้งต้น ห้ามเปลี่ยนบัญชีที่ผู้ใช้แก้เอง
async function migrateDemoUsers(client: pg.PoolClient) {
  const demo = [
    ['admin', 'admin1234', process.env.DEMO_ADMIN_PASSWORD],
    ['user', 'user1234', process.env.DEMO_EDITOR_PASSWORD],
    ['username', 'user0000', process.env.DEMO_VIEWER_PASSWORD],
  ] as const;
  const result = await client.query<DbUser>(
    'SELECT * FROM users WHERE lower(email) = ANY($1::text[]) ORDER BY id FOR UPDATE',
    [demo.flatMap(([name]) => [name + '@metro.test', name + '@example.com'])],
  );
  if (result.rows.length !== demo.length) return;
  const changes = [];
  for (const [name, original, password] of demo) {
    const user = result.rows.find(row => row.username === name && row.email === name + '@metro.test');
    if (!user || user.status !== 'active' || !password || password.length < 12 ||
        user.role !== (name === 'admin' ? 'super_admin' : 'general_user') ||
        !verifyPassword(original, user.password_hash)) return;
    changes.push({ id: user.id, email: name + '@example.com', hash: hashPassword(password) });
  }
  for (const change of changes) {
    await client.query('UPDATE users SET email=$1, password_hash=$2 WHERE id=$3',
      [change.email, change.hash, change.id]);
    await client.query('DELETE FROM sessions WHERE user_id=$1', [change.id]);
  }
  console.log('Migrated 3 legacy demo accounts');
}

/** สร้างบัญชีและหน้าตัวอย่างเมื่อฐานข้อมูลยังว่าง */
async function seed() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // ล็อกไม่ให้สอง instance seed พร้อมกัน
    await client.query('SELECT pg_advisory_xact_lock(918273)');
    const count = await client.query<{ n: string }>('SELECT COUNT(*) AS n FROM users');
    if (Number(count.rows[0]?.n ?? 0) > 0) {
      if (process.env.NODE_ENV === 'production') await migrateDemoUsers(client);
      await client.query('COMMIT');
      return;
    }

    const now = new Date().toISOString();
    // ห้ามใช้รหัสผ่านตัวอย่างจากเครื่องพัฒนาเมื่อเปิดระบบสาธารณะ
    const demoHash = (key: string, local: string) => {
      const password = process.env[key];
      if (process.env.NODE_ENV === 'production' && !password) throw Error('Missing ' + key);
      return hashPassword(password || local);
    };
    const insertUser =
      'INSERT INTO users (username, email, password_hash, role, status, created_at) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id';

    await client.query(insertUser, ['admin', 'admin@example.com', demoHash('DEMO_ADMIN_PASSWORD', 'admin1234'), 'super_admin', 'active', now]);
    await client.query(insertUser, ['user', 'user@example.com', demoHash('DEMO_EDITOR_PASSWORD', 'user1234'), 'general_user', 'active', now]);
    await client.query(insertUser, ['username', 'username@example.com', demoHash('DEMO_VIEWER_PASSWORD', 'user0000'), 'general_user', 'active', now]);

    const admin = await client.query<{ id: number }>("SELECT id FROM users WHERE username = 'admin'");

    const page = await client.query<{ id: number }>(
      'INSERT INTO pages (title, slug, owner_id, published, version, created_at, updated_at) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id',
      ['ยินดีต้อนรับสู่ Block Pages', 'welcome', admin.rows[0].id, 1, 1, now, now],
    );

    await client.query(
      `INSERT INTO page_permissions(page_id, user_id, role)
       SELECT $1, id, CASE WHEN username = 'user' THEN 'editor' ELSE 'viewer' END
       FROM users WHERE username IN ('user','username')`,
      [page.rows[0].id],
    );

    const insertBlock =
      'INSERT INTO blocks (id, page_id, parent_id, type, content, position, updated_at) VALUES ($1, $2, $3, $4, $5, $6, $7)';

    const demoBlocks: Array<{ type: string; content: Record<string, unknown>; children?: Array<{ type: string; content: Record<string, unknown> }> }> = [
      { type: 'heading1', content: { text: 'Block Pages' } },
      { type: 'paragraph', content: { text: 'ระบบจัดการเนื้อหาแบบ Block คล้าย Notion สร้างหน้าเอกสาร เพิ่มเนื้อหา ลากเรียงลำดับ แชร์ให้ทีมแก้ไข และเผยแพร่เป็นหน้าเว็บสาธารณะได้' } },
      { type: 'image', content: { url: '/workspace.svg', caption: 'พื้นที่ทำงานของทีม' } },
      { type: 'post', content: { author: 'admin', createdAt: now, text: 'ยินดีต้อนรับ ลองพิมพ์ / ในบรรทัดว่างเพื่อเลือกบล็อก' } },
      { type: 'heading2', content: { text: 'สิ่งที่ทำได้' } },
      {
        type: 'checklist',
        content: { text: 'สร้างหน้าและแก้ไข Block หลายประเภท', checked: true },
      },
      {
        type: 'toggle',
        content: { text: 'ลากเรียงลำดับ Block และซ้อน Block ย่อยได้' },
        children: [
          { type: 'paragraph', content: { text: 'Block ย่อยอยู่ภายใต้ Block แม่ และเลื่อนลำดับได้อิสระ' } },
        ],
      },
      {
        type: 'checklist',
        content: { text: 'แชร์หน้าให้ Editor หรือ Viewer', checked: false },
      },
      { type: 'paragraph', content: { text: 'ระบบบันทึกเมื่อหยุดพิมพ์ และแจ้งเตือนเมื่อมีคนแก้ไขพร้อมกัน' } },
      { type: 'heading2', content: { text: 'ลองแก้ไขดู' } },
      { type: 'paragraph', content: { text: 'เปิดเอกสารจากพื้นที่ทำงานเพื่อเริ่มแก้ไขหรือเผยแพร่' } },
    ];

    let rootPos = 0;
    for (const item of demoBlocks) {
      const rootId = randomUUID();
      await client.query(insertBlock, [rootId, page.rows[0].id, null, item.type, JSON.stringify(item.content), rootPos++, now]);
      let childPos = 0;
      for (const child of item.children ?? []) {
        await client.query(insertBlock, [randomUUID(), page.rows[0].id, rootId, child.type, JSON.stringify(child.content), childPos++, now]);
      }
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

/** เตรียมฐานข้อมูลให้พร้อมก่อนเริ่มรับคำขอ */
export async function initDb() {
  await createSchema();
  await seed();
}
