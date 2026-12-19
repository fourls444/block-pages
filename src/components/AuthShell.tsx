import type { ReactNode } from 'react';
import { LayoutGrid } from 'lucide-react';

const highlights = [
  'เขียนเนื้อหาเป็น Block ได้อิสระ',
  'แชร์หน้าให้ทีมเพื่อแก้ไขหรืออ่านอย่างเดียว',
  'เผยแพร่เป็นลิงก์สาธารณะได้ทันที',
];

interface AuthShellProps {
  title: string;
  subtitle: string;
  children: ReactNode;
}

/** โครงหน้าร่วมของ Login และ Register: แผงแบรนด์ด้านซ้าย + ฟอร์มด้านขวา */
export default function AuthShell({ title, subtitle, children }: AuthShellProps) {
  return (
    <div className="min-h-screen bg-paper lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <aside className="hidden bg-accent-800 p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/25 bg-white/10">
            <LayoutGrid size={16} />
          </span>
          <span className="text-sm font-semibold tracking-tight">Block Pages</span>
        </div>

        <div className="max-w-xs">
          <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-accent-300">เอกสารแบบ Block</p>
          <h2 className="mt-4 text-[26px] font-semibold leading-snug text-white">
            เขียนเอกสารเร็วขึ้น
            <br />
            จัดเรียง Block ได้อิสระ
          </h2>
          <ul className="mt-8 space-y-2.5 border-t border-white/15 pt-6">
            {highlights.map((item) => (
              <li key={item} className="flex gap-2.5 text-[13px] leading-6 text-accent-100">
                <span className="mt-2.5 h-px w-3 shrink-0 bg-accent-300" />
                {item}
              </li>
            ))}
          </ul>
        </div>

        <p className="text-xs text-accent-200/70">© {new Date().getFullYear()} Block Pages</p>
      </aside>

      <main className="flex min-h-screen items-center justify-center px-5 py-12 sm:px-8">
        <div className="w-full max-w-[380px]">
          <div className="mb-7">
            <span className="mb-5 flex h-9 w-9 items-center justify-center rounded-lg bg-accent-600 text-white lg:hidden">
              <LayoutGrid size={17} />
            </span>
            <h1 className="text-[22px] font-semibold tracking-tight text-ink-900">{title}</h1>
            <p className="mt-1 text-sm text-ink-500">{subtitle}</p>
          </div>
          {children}
        </div>
      </main>
    </div>
  );
}
