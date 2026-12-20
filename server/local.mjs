// เครื่อง Windows ที่ติดตั้ง PostgreSQL 18 ใช้ฐานแยกใน data/ โดยไม่แก้ service เดิม
import { existsSync, mkdirSync, writeFileSync, unlinkSync, readFileSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';

const bin = process.env.PG_BIN || join(process.env.ProgramFiles || 'C:/Program Files', 'PostgreSQL/18/bin');
const ctl = join(bin, 'pg_ctl.exe');
const dir = 'data/dev-pg';
if (!existsSync(ctl)) throw Error('ไม่พบ PostgreSQL 18 กรุณากำหนด PG_BIN ให้ชี้ไปที่โฟลเดอร์ bin');
if (process.env.DATABASE_URL) throw Error('มี DATABASE_URL อยู่แล้ว ให้ใช้ npm run dev');
if (!existsSync('.env') && !existsSync(dir)) {
  mkdirSync('data', { recursive: true });
  const password = randomUUID();
  const file = 'data/dev-password';
  writeFileSync(file, password + '\n', { flag: 'wx' });
  try {
    execFileSync(join(bin, 'initdb.exe'), ['-D', dir, '-U', 'blockdev', '-A', 'scram-sha-256',
      '--pwfile=' + file, '-E', 'UTF8', '--locale=C'], { stdio: 'inherit' });
    writeFileSync('.env', 'DATABASE_URL=postgresql://blockdev:' + password + '@127.0.0.1:55184/postgres\n', { flag: 'wx' });
  } finally {
    unlinkSync(file);
  }
}
if (!existsSync(dir) || !existsSync('.env') || !readFileSync('.env', 'utf8').includes('@127.0.0.1:55184/postgres')) {
  throw Error('ตรวจสอบ .env และ data/dev-pg หรือใช้ npm run dev กับฐานที่ตั้งค่าเอง');
}
if (spawnSync(ctl, ['status', '-D', dir]).status !== 0) {
  execFileSync(ctl, ['start', '-D', dir, '-l', 'data/dev-pg.log', '-o', '-p 55184 -h 127.0.0.1'], { stdio: 'inherit' });
}
