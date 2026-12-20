import type { ReactNode } from 'react';
import Brand from './Brand';

interface AuthShellProps {
  title: string;
  subtitle: string;
  children: ReactNode;
}

export default function AuthShell({ title, subtitle, children }: AuthShellProps) {
  return (
    <div className="min-h-dvh bg-white lg:grid lg:grid-cols-2">
      <aside className="auth-art hidden flex-col justify-between p-12 lg:flex">
        <Brand />
        <div className="my-8 text-center">
          <img src="/workspace.svg" className="mx-auto w-full max-w-[520px]" alt="" />
          <h2 className="mt-6 text-[clamp(26px,2.4vw,40px)] font-bold">ทุกไอเดีย เริ่มที่หน้าเปล่า</h2>
          <p className="mt-2 text-ink-600">เขียน จัดเรียงบล็อก และแชร์เอกสารให้ทีมในที่เดียว</p>
        </div>
        <div className="h-9" />
      </aside>
      <main className="flex min-h-dvh items-center justify-center px-6 py-10">
        <div className="auth-form w-full max-w-[400px]">
          <div className="mb-12 lg:hidden"><Brand /></div>
          <h1 className="text-[32px] font-bold">{title}</h1>
          <p className="mb-8 mt-1 text-ink-500">{subtitle}</p>
          {children}
        </div>
      </main>
    </div>
  );
}
