import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { FileQuestion, LayoutGrid, Loader2 } from 'lucide-react';
import BlockView from '../components/BlockView';
import { getApiError, publicApi } from '../services/api';
import type { PublicPageData } from '../types';
import { buildTree } from '../utils/blockTree';
import { formatDateTime } from '../utils/format';

/** หน้าสาธารณะ /p/:slug — เปิดได้โดยไม่ต้อง Login (เฉพาะหน้าที่เผยแพร่แล้ว) */
export default function PublicPage() {
  const { slug = '' } = useParams();
  const [data, setData] = useState<PublicPageData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ status: number; message: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setData(null);
    publicApi
      .get(slug)
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .catch((err) => {
        if (!cancelled) {
          const info = getApiError(err);
          setError({ status: info.status, message: info.message });
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [slug]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-paper">
        <Loader2 size={22} className="animate-spin text-ink-400" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-paper px-4">
        <div className="card w-full max-w-md p-8 text-center">
          <FileQuestion className="mx-auto mb-3 text-ink-300" size={32} />
          <h1 className="text-lg font-semibold">
            {error?.status === 404 ? 'ไม่พบหน้าเอกสารนี้' : 'เปิดหน้าเอกสารไม่ได้'}
          </h1>
          <p className="mt-2 text-sm leading-6 text-ink-500">
            {error?.status === 404
              ? 'ลิงก์อาจไม่ถูกต้อง หรือหน้านี้ยังไม่เผยแพร่'
              : error?.message}
          </p>
        </div>
      </div>
    );
  }

  const nodes = buildTree(data.blocks);

  return (
    <div className="min-h-screen bg-paper">
      <header className="border-b border-line bg-white">
        <div className="mx-auto flex max-w-2xl items-center gap-2.5 px-4 py-3.5 sm:px-6">
          <span className="flex h-7 w-7 items-center justify-center rounded-md bg-accent-700 text-white">
            <LayoutGrid size={14} />
          </span>
          <span className="text-sm font-semibold tracking-tight text-ink-900">Block Pages</span>
          <span className="ml-auto text-[11px] text-ink-400">เผยแพร่แล้ว</span>
        </div>
      </header>

      <article className="mx-auto max-w-2xl px-4 py-10 sm:px-6 sm:py-14">
        <h1 className="mb-2 text-[32px] font-semibold leading-tight sm:text-[38px]">{data.page.title}</h1>
        <p className="mb-8 border-b border-line pb-6 text-xs text-ink-400">
          เผยแพร่ล่าสุด {formatDateTime(data.page.updatedAt)}
        </p>
        <BlockView nodes={nodes} />
      </article>

      <footer className="mx-auto max-w-2xl px-4 pb-12 text-center text-xs text-ink-400 sm:px-6">
        หน้าเอกสารจาก Block Pages
      </footer>
    </div>
  );
}
