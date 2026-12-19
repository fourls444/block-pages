# Block Pages — ระบบจัดการเนื้อหาแบบ Block (Metro Machinery Frontend Test)

เว็บแอปสำหรับสร้างหน้าเอกสารแบบ Block คล้าย Notion: เพิ่มเนื้อหา ลากเรียงลำดับ ซ้อน Block ย่อย แชร์ให้ทีมแก้ไข และเผยแพร่เป็นหน้าสาธารณะที่ `/p/:slug` ได้

## Tech Stack

| ส่วน | เทคโนโลยี |
| --- | --- |
| Frontend | React 19 + TypeScript + Vite + Tailwind CSS v4 |
| Routing / State | React Router, Zustand |
| HTTP / Drag & Drop | Axios, dnd-kit |
| Backend (Mock API) | Express + PostgreSQL (`pg`) |
| Icons | Lucide React |

## วิธีรันในเครื่อง

ต้องมี **Node.js 24 ขึ้นไป** และ **PostgreSQL** 1 ฐานข้อมูล

```bash
npm install
# ตั้งค่า DATABASE_URL ใน .env หรือ environment variable เช่น
# DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5432/block_pages
export DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5432/block_pages
npm run dev
```

เปิด `http://127.0.0.1:5173` (Vite proxy `/api` ไปที่ Express พอร์ต 4000)

ตาราง บัญชีทดสอบ และหน้าตัวอย่างถูกสร้างอัตโนมัติเมื่อ server เริ่มทำงานครั้งแรก (ถ้าฐานข้อมูลยังไม่มีผู้ใช้)

### บัญชีทดสอบ (สร้างจาก seed)

| บทบาท | ชื่อผู้ใช้ | อีเมล | รหัสผ่าน |
| --- | --- | --- | --- |
| Super Admin | `admin` | admin@metro.test | `admin1234` |
| General User | `user` | user@metro.test | `user1234` |
| General User | `username` | username@metro.test | `user0000` |

หน้าตัวอย่างที่เผยแพร่แล้ว: `/p/welcome`

## รันแบบ Production

```bash
npm run build   # typecheck + build หน้าเว็บลง dist/
npm start       # Express เสิร์ฟทั้ง API และ dist/ ที่พอร์ต 4000
```

เปิด `http://127.0.0.1:4000` — ตั้งค่าเพิ่มเติมได้ตาม `.env.example` (`PORT`, `HOST`, `API_DELAY_MS`, `SESSION_TTL_SECONDS`, `COOKIE_SECURE`, `DATABASE_URL`)

## Deploy บน Render (Free) + Render Postgres (Free)

repo นี้มี `render.yaml` (Render Blueprint) กำหนด web service และฐานข้อมูลให้แล้ว

1. Render → **New → Blueprint** → เลือก GitHub repo นี้ (branch `main`) → Apply
   - ได้ web service `block-pages` (Node, Free) และฐานข้อมูล `block-pages-db` (Postgres, Free) ใน region `singapore`
   - `DATABASE_URL` ถูกส่งเข้า service ให้อัตโนมัติ (internal connection string)
   - `NODE_ENV=production`, `COOKIE_SECURE=true`, `API_DELAY_MS=0` ตั้งไว้ใน `render.yaml` แล้ว
2. รอ build (`npm install --include=dev && npm run build`) และ start (`npm start`) เสร็จ แล้วเปิด URL `https://<ชื่อ service>.onrender.com`

ถ้าไม่ใช้ Blueprint: สร้าง Postgres (Free) ก่อน แล้วสร้าง Web Service จาก repo นี้ ตั้งค่า Build `npm install --include=dev && npm run build`, Start `npm start`, และใส่ Environment `DATABASE_URL` (internal connection string ของฐานข้อมูล), `NODE_ENV=production`, `COOKIE_SECURE=true`, `API_DELAY_MS=0`

หมายเหตุ:
- Free web service หลับหลังไม่มีคนเข้า 15 นาที คำขอแรกจะช้าประมาณ 1 นาทีแล้วตื่นเอง
- **Render Postgres Free หมดอายุ 30 วันหลังสร้าง** (ต่ออีก 14 วันก่อนลบ) เหมาะกับข้อมูล mock-up สำหรับทดสอบเท่านั้น
- ไฟล์ระบบทั้งหมดอยู่ในฐานข้อมูล ไม่มีไฟล์ในเครื่องเซิร์ฟเวอร์ จึงไม่ต้องใช้ persistent disk

## ฟีเจอร์ตาม Requirement

- **Register / Login / Session** — สมัครด้วยชื่อผู้ใช้ 4–20 ตัว อีเมลไม่ซ้ำ และรหัสผ่าน 8 ตัวขึ้นไป แสดง error ใต้ช่อง; บัญชีใหม่สถานะ `pending` รอ Admin อนุมัติ; session เก็บใน HttpOnly cookie อายุ 2 ชั่วโมง หมดอายุแล้วกลับหน้า Login
- **Role & Permission**
  - `Super Admin` จัดการผู้ใช้ทุกคน และเข้าถึง/แก้ไขทุกหน้า
  - `General User` สร้าง จัดการ แชร์ และเผยแพร่หน้าเอกสารของตัวเอง
  - `Editor` แก้ไขเนื้อหาของหน้าที่ถูกแชร์ได้
  - `Viewer` อ่านได้อย่างเดียว ไม่เห็นเครื่องมือแก้ไข และเรียก API แก้ไขจะได้ 403
- **Page Management** — รายการหน้า ค้นหาชื่อ (หน่วง 300ms) เลื่อนลงเพื่อโหลดเพิ่มครั้งละ 8 รายการ สร้าง เปลี่ยนชื่อ ลบพร้อมยืนยัน แชร์เป็น Editor/Viewer และ Publish
- **Public Page** — `/p/:slug` เปิดได้โดยไม่ต้อง Login; ยกเลิก Publish แล้วลิงก์เดิมเปิดไม่ได้ (404)
- **Block Editor** — Block ชนิดข้อความ, หัวข้อ 1–3, Checklist, Quote, Code, รูปภาพ (URL หรืออัปโหลด ≤ 2 MB); Block ซ้อนกันได้; Enter ขึ้น Block ใหม่; ลากเรียงลำดับด้วย dnd-kit; ย่อ/ลดระดับ; ลบแล้วมีปุ่ม **เลิกทำ (Undo)**
- **Optional**
  - **Undo / Redo ด้วยคีย์บอร์ด** — `Ctrl+Z` ย้อนกลับ, `Ctrl+Shift+Z` หรือ `Ctrl+Y` ทำซ้ำ เก็บประวัติ 50 ขั้น (พิมพ์ต่อเนื่องใน Block เดียวกันนับเป็นขั้นเดียว) ใช้ได้กับทุกการแก้ไข Block: เพิ่ม ลบ แก้ข้อความ เปลี่ยนชนิด ย่อ/ลดระดับ ย้ายลำดับ
  - **Keyboard Navigation** — `Tab` / `Shift+Tab` ย่อหรือลดระดับ Block; `ArrowUp` / `ArrowDown` ที่หัวหรือท้ายข้อความเพื่อย้ายไป Block ก่อนหน้า/ถัดไป
  - **Performance 300 Blocks** — `BlockItem` ใช้ `React.memo` และการอัปเดต Block คง reference ของส่วนที่ไม่เปลี่ยน (`updateBlockInTree`) เพื่อลดการ re-render เมื่อหน้าเอกสารมี Block จำนวนมาก
- **Auto Save & Conflict** — Debounce 600ms แสดงสถานะ กำลังบันทึก / บันทึกแล้ว / บันทึกไม่สำเร็จ + ปุ่มลองใหม่ (ข้อความไม่หาย) และเมื่อ API ตอบ **409 Conflict** จะไม่เขียนทับอัตโนมัติ แต่ให้เลือกโหลดเวอร์ชันล่าสุดหรือบันทึกทับ
- **Mock API** — Express + PostgreSQL เก็บข้อมูลในฐานข้อมูล จำลองความหน่วง 120ms (`API_DELAY_MS`)

## API หลัก

| Method | Endpoint | หน้าที่ |
| --- | --- | --- |
| POST | `/api/auth/register` | สมัครสมาชิก (รออนุมัติ) |
| POST | `/api/auth/login` | เข้าสู่ระบบ |
| GET | `/api/auth/me` | ตรวจ session |
| POST | `/api/auth/logout` | ออกจากระบบ |
| GET | `/api/pages?search=&limit=&skip=` | รายการหน้า (แบ่งหน้า) |
| POST | `/api/pages` | สร้างหน้า |
| GET | `/api/pages/:id` | หน้า + Block + ผู้รับแชร์ |
| PATCH | `/api/pages/:id` | บันทึกเนื้อหา (version → 409), เปลี่ยนชื่อ, slug, Publish |
| DELETE | `/api/pages/:id` | ลบหน้า (เจ้าของ) |
| POST | `/api/pages/:id/share` | แชร์/เปลี่ยนสิทธิ์/ยกเลิก (`editor`, `viewer`, `remove`) |
| POST | `/api/pages/:id/blocks` | เพิ่ม Block |
| PATCH | `/api/blocks/:id` | แก้ Block |
| POST | `/api/blocks/:id/move` | ย้าย Block |
| DELETE | `/api/blocks/:id` | ลบ Block และ Block ลูก |
| POST | `/api/uploads` | อัปโหลดรูป (data URL) |
| GET | `/api/users` | รายชื่อผู้ใช้ (Admin เห็นครบ) |
| PATCH | `/api/users/:id` | อนุมัติ/ระงับ/เปลี่ยนสิทธิ์ |
| DELETE | `/api/users/:id` | ลบผู้ใช้ |
| GET | `/api/public/:slug` | หน้าสาธารณะ (เฉพาะที่ Publish) |

## โครงสร้างโปรเจกต์

```text
src/
  components/   Sidebar, Modal, BlockItem, BlockMenu, BlockView, ShareModal
  pages/        Login, Register, Dashboard, Editor, Users, PublicPage
  stores/       authStore, editorStore (auto save, conflict, undo)
  services/     api.ts (axios + error helper)
  utils/        blockTree.ts (ต้นไม้ Block), validation.ts, format.ts
  types.ts, App.tsx, main.tsx, index.css
server/
  index.ts      Express + static dist + fallback
  db.ts         connection pool (pg) + schema + seed
  auth.ts       password hash (scrypt), session cookie, middleware
  blocks-util.ts ตรวจ/บันทึก Block
  routes/       auth, pages, blocks, users, public, uploads
```

## ข้อจำกัดที่ทราบ

- ฐานข้อมูลต้องมี `DATABASE_URL` ตลอดเวลา (ไม่มี fallback เป็นไฟล์ในเครื่อง)
- Render Postgres Free หมดอายุ 30 วันหลังสร้าง — ข้อมูลทั้งหมดจะหายเมื่อหมดอายุ ใช้สำหรับ mock-up/ทดสอบเท่านั้น
- ยังไม่ได้เพิ่ม Unit Test / Component Test (Optional) ในโปรเจกต์นี้
- รูปภาพเก็บเป็น BYTEA ใน PostgreSQL (≤ 2 MB ต่อรูป) เพื่อให้ deploy ได้โดยไม่ต้องตั้ง storage เพิ่ม
