import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ExternalLink,
  FileText,
  Globe,
  GlobeLock,
  Loader2,
  Pencil,
  Plus,
  Search,
  Share2,
  Trash2,
  X,
} from 'lucide-react';
import Modal from '../components/Modal';
import ShareModal from '../components/ShareModal';
import { getApiError, pagesApi } from '../services/api';
import { useAuthStore } from '../stores/authStore';
import type { PageMeta } from '../types';
import { formatDateTime, roleLabel } from '../utils/format';
import { validatePageTitle } from '../utils/validation';

const PAGE_SIZE = 8; // โหลดครั้งละ 8 รายการ แล้วโหลดเพิ่มเมื่อเลื่อนลง

const iconButton =
  'flex h-8 w-8 items-center justify-center rounded-lg text-ink-400 transition-colors hover:bg-paper-deep hover:text-ink-800';

function roleBadgeClass(role: string | undefined): string {
  switch (role) {
    case 'owner':
      return 'badge bg-accent-50 text-accent-700';
    case 'editor':
      return 'badge bg-[#eaf1f6] text-[#2c5673]';
    default:
      return 'badge bg-[#f6efe2] text-[#7a5a23]';
  }
}

export default function Dashboard() {
  const user = useAuthStore((state) => state.user);
  const navigate = useNavigate();

  const [items, setItems] = useState<PageMeta[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [createError, setCreateError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const [renameTarget, setRenameTarget] = useState<PageMeta | null>(null);
  const [renameTitle, setRenameTitle] = useState('');
  const [renameError, setRenameError] = useState<string | null>(null);
  const [renaming, setRenaming] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<PageMeta | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [shareTarget, setShareTarget] = useState<PageMeta | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);

  const requestSeq = useRef(0);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 4000);
    return () => clearTimeout(timer);
  }, [notice]);

  // หน่วงการค้นหา 300ms กันยิง request ทุกตัวอักษร
  useEffect(() => {
    const timer = setTimeout(() => setSearch(searchInput.trim()), 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    const seq = ++requestSeq.current;
    setLoading(true);
    setListError(null);
    pagesApi
      .list({ search, limit: PAGE_SIZE, skip: 0 })
      .then((res) => {
        if (seq !== requestSeq.current) return;
        setItems(res.items);
        setTotal(res.total);
      })
      .catch((err) => {
        if (seq === requestSeq.current) setListError(getApiError(err).message);
      })
      .finally(() => {
        if (seq === requestSeq.current) setLoading(false);
      });
  }, [search, reloadKey]);

  const loadMore = useCallback(async () => {
    if (loading || loadingMore || items.length >= total) return;
    const seq = requestSeq.current;
    setLoadingMore(true);
    try {
      const res = await pagesApi.list({ search, limit: PAGE_SIZE, skip: items.length });
      if (seq !== requestSeq.current) return;
      setItems((prev) => [
        ...prev,
        ...res.items.filter((item) => !prev.some((existing) => existing.id === item.id)),
      ]);
      setTotal(res.total);
    } catch (err) {
      if (seq === requestSeq.current) setListError(getApiError(err).message);
    } finally {
      setLoadingMore(false);
    }
  }, [loading, loadingMore, items.length, total, search]);

  // เลื่อนลงจนถึงจุดสิ้นสุดรายการแล้วโหลดเพิ่มอัตโนมัติ
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) void loadMore();
      },
      { rootMargin: '200px' },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [loadMore]);

  const handleCreate = async () => {
    const err = validatePageTitle(newTitle);
    if (err) {
      setCreateError(err);
      return;
    }
    setCreating(true);
    setCreateError(null);
    try {
      const page = await pagesApi.create(newTitle.trim());
      setCreateOpen(false);
      setNewTitle('');
      navigate(`/pages/${page.id}`);
    } catch (error) {
      const info = getApiError(error);
      setCreateError(info.fieldErrors.title || info.message);
    } finally {
      setCreating(false);
    }
  };

  const openRename = (page: PageMeta) => {
    setRenameTarget(page);
    setRenameTitle(page.title);
    setRenameError(null);
  };

  const handleRename = async () => {
    if (!renameTarget) return;
    const err = validatePageTitle(renameTitle);
    if (err) {
      setRenameError(err);
      return;
    }
    setRenaming(true);
    setRenameError(null);
    try {
      const res = await pagesApi.update(renameTarget.id, { title: renameTitle.trim() });
      setItems((prev) =>
        prev.map((item) =>
          item.id === renameTarget.id
            ? { ...item, title: res.page.title, updatedAt: res.page.updatedAt }
            : item,
        ),
      );
      setRenameTarget(null);
      setNotice('เปลี่ยนชื่อหน้าแล้ว');
    } catch (error) {
      const info = getApiError(error);
      setRenameError(info.fieldErrors.title || info.message);
    } finally {
      setRenaming(false);
    }
  };

  const handleTogglePublish = async (page: PageMeta) => {
    setBusyId(page.id);
    setActionError(null);
    try {
      const res = await pagesApi.update(page.id, { published: !page.published });
      setItems((prev) =>
        prev.map((item) =>
          item.id === page.id
            ? {
                ...item,
                published: res.page.published,
                slug: res.page.slug,
                updatedAt: res.page.updatedAt,
              }
            : item,
        ),
      );
      setNotice(
        res.page.published
          ? `เผยแพร่แล้ว เปิดดูได้ที่ /p/${res.page.slug}`
          : 'เลิกเผยแพร่แล้ว ลิงก์สาธารณะจะเปิดไม่ได้',
      );
    } catch (error) {
      setActionError(getApiError(error).message);
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setActionError(null);
    try {
      await pagesApi.remove(deleteTarget.id);
      setItems((prev) => prev.filter((item) => item.id !== deleteTarget.id));
      setTotal((value) => Math.max(0, value - 1));
      setDeleteTarget(null);
      setNotice('ลบหน้าเอกสารแล้ว');
    } catch (error) {
      setActionError(getApiError(error).message);
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-7 sm:px-8 sm:py-10">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4 border-b border-line pb-5">
        <div>
          <p className="section-label">พื้นที่ทำงาน</p>
          <h1 className="mt-1.5 text-2xl font-semibold">หน้าเอกสาร</h1>
          <p className="mt-1 text-sm text-ink-500">
            {user?.role === 'super_admin'
              ? 'คุณเห็นทุกหน้าในระบบ (Super Admin)'
              : 'หน้าของคุณและหน้าที่แชร์ให้คุณ'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setCreateOpen(true);
            setNewTitle('');
            setCreateError(null);
          }}
          className="btn-primary"
        >
          <Plus size={16} /> สร้างหน้าใหม่
        </button>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="relative min-w-0 flex-1 sm:max-w-xs">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-400" />
          <input
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            placeholder="ค้นหาหน้าเอกสาร"
            aria-label="ค้นหาหน้าเอกสาร"
            className="input !pl-9 !pr-9"
          />
          {searchInput && (
            <button
              type="button"
              onClick={() => setSearchInput('')}
              aria-label="ล้างคำค้นหา"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-ink-400 transition-colors hover:text-ink-800"
            >
              <X size={15} />
            </button>
          )}
        </div>
        <span className="text-xs text-ink-500">
          ทั้งหมด {total} หน้า
        </span>
      </div>

      {notice && (
        <div className="mb-4 border-l-2 border-accent-500 bg-accent-50 px-4 py-2.5 text-sm text-accent-800">
          {notice}
        </div>
      )}
      {actionError && (
        <div role="alert" className="mb-4 border-l-2 border-[#a93226] bg-[#fbf1ef] px-4 py-2.5 text-sm text-[#8f291f]">
          {actionError}
        </div>
      )}

      {loading ? (
        <div className="space-y-2" aria-label="กำลังโหลดรายการหน้า">
          {[0, 1, 2].map((index) => (
            <div key={index} className="h-[70px] animate-pulse rounded-xl bg-paper-deep" />
          ))}
        </div>
      ) : listError ? (
        <div className="card p-8 text-center text-sm text-[#8f291f]">
          <p>{listError}</p>
          <button type="button" className="btn-secondary mt-4" onClick={() => setReloadKey((key) => key + 1)}>
            ลองใหม่
          </button>
        </div>
      ) : items.length === 0 ? (
        <div className="card flex flex-col items-center px-6 py-14 text-center">
          <FileText size={26} className="mb-3 text-ink-300" />
          <p className="font-medium text-ink-900">
            {search ? 'ไม่พบหน้าที่ตรงกับคำค้นหา' : 'ยังไม่มีหน้าเอกสาร'}
          </p>
          <p className="mt-1 text-sm text-ink-500">
            {search ? 'ลองค้นหาด้วยคำอื่น' : 'กด "สร้างหน้าใหม่" เพื่อเริ่มเขียน'}
          </p>
        </div>
      ) : (
        <>
          <div className="card overflow-hidden">
            <ul className="divide-y divide-line">
              {items.map((page) => {
                const isOwner = page.role === 'owner';
                return (
                  <li
                    key={page.id}
                    className="flex flex-col gap-3 px-4 py-3.5 transition-colors hover:bg-paper/70 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          to={`/pages/${page.id}`}
                          className="truncate text-[15px] font-medium text-ink-900 hover:text-accent-700 hover:underline hover:underline-offset-2"
                        >
                          {page.title}
                        </Link>
                        <span className={roleBadgeClass(page.role)}>{roleLabel(page.role)}</span>
                        {page.published ? (
                          <span className="badge bg-accent-100 text-accent-800">
                            <Globe size={11} /> เผยแพร่แล้ว
                          </span>
                        ) : (
                          <span className="badge bg-paper-deep text-ink-500">ฉบับร่าง</span>
                        )}
                      </div>
                      <p className="mt-1 truncate text-xs text-ink-500">
                        แก้ไขล่าสุด {formatDateTime(page.updatedAt)}
                        {user?.role === 'super_admin' && page.ownerName
                          ? ` · เจ้าของ ${page.ownerName}`
                          : ''}
                        {page.published ? ` · /p/${page.slug}` : ''}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1 sm:justify-end">
                      <Link
                        to={`/pages/${page.id}`}
                        className="inline-flex h-8 items-center rounded-lg border border-line-strong bg-white px-3 text-xs font-medium text-ink-700 transition-colors hover:bg-paper-deep"
                      >
                        เปิด
                      </Link>
                      {isOwner && (
                        <button
                          type="button"
                          onClick={() => openRename(page)}
                          className={iconButton}
                          title="เปลี่ยนชื่อ"
                          aria-label={`เปลี่ยนชื่อ ${page.title}`}
                        >
                          <Pencil size={15} />
                        </button>
                      )}
                      {isOwner && (
                        <button
                          type="button"
                          onClick={() => setShareTarget(page)}
                          className={iconButton}
                          title="แชร์"
                          aria-label={`แชร์ ${page.title}`}
                        >
                          <Share2 size={15} />
                        </button>
                      )}
                      {isOwner && (
                        <button
                          type="button"
                          onClick={() => void handleTogglePublish(page)}
                          disabled={busyId === page.id}
                          className={iconButton}
                          title={page.published ? 'เลิกเผยแพร่' : 'เผยแพร่'}
                          aria-label={page.published ? `เลิกเผยแพร่ ${page.title}` : `เผยแพร่ ${page.title}`}
                        >
                          {busyId === page.id ? (
                            <Loader2 size={15} className="animate-spin" />
                          ) : page.published ? (
                            <GlobeLock size={15} />
                          ) : (
                            <Globe size={15} />
                          )}
                        </button>
                      )}
                      {page.published && (
                        <a
                          href={`/p/${page.slug}`}
                          target="_blank"
                          rel="noreferrer"
                          className={iconButton}
                          title="เปิดหน้าสาธารณะในแท็บใหม่"
                          aria-label={`เปิดหน้าสาธารณะของ ${page.title}`}
                        >
                          <ExternalLink size={15} />
                        </a>
                      )}
                      {isOwner && (
                        <button
                          type="button"
                          onClick={() => {
                            setDeleteTarget(page);
                            setActionError(null);
                          }}
                          className={`${iconButton} hover:bg-[#fbf1ef] hover:text-[#a93226]`}
                          title="ลบ"
                          aria-label={`ลบ ${page.title}`}
                        >
                          <Trash2 size={15} />
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>

          <div ref={sentinelRef} className="flex justify-center py-5">
            {loadingMore ? (
              <Loader2 size={17} className="animate-spin text-ink-400" />
            ) : items.length < total ? (
              <button type="button" onClick={() => void loadMore()} className="btn-ghost text-sm">
                โหลดเพิ่ม ({items.length}/{total})
              </button>
            ) : (
              <span className="text-xs text-ink-400">แสดงครบ {total} รายการ</span>
            )}
          </div>
        </>
      )}

      {/* สร้างหน้าใหม่ */}
      <Modal
        open={createOpen}
        title="สร้างหน้าใหม่"
        onClose={() => setCreateOpen(false)}
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={() => setCreateOpen(false)}>
              ยกเลิก
            </button>
            <button type="button" className="btn-primary" disabled={creating} onClick={() => void handleCreate()}>
              {creating && <Loader2 size={15} className="animate-spin" />}
              สร้างหน้า
            </button>
          </>
        }
      >
        <label htmlFor="new-page-title" className="label">
          ชื่อหน้าเอกสาร
        </label>
        <input
          id="new-page-title"
          value={newTitle}
          onChange={(event) => setNewTitle(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') void handleCreate();
          }}
          className="input"
          placeholder="เช่น คู่มือการใช้งาน"
          autoFocus
        />
        {createError && <p className="field-error">{createError}</p>}
      </Modal>

      {/* เปลี่ยนชื่อ */}
      <Modal
        open={!!renameTarget}
        title="เปลี่ยนชื่อหน้า"
        onClose={() => setRenameTarget(null)}
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={() => setRenameTarget(null)}>
              ยกเลิก
            </button>
            <button type="button" className="btn-primary" disabled={renaming} onClick={() => void handleRename()}>
              {renaming && <Loader2 size={15} className="animate-spin" />}
              บันทึก
            </button>
          </>
        }
      >
        <label htmlFor="rename-page-title" className="label">
          ชื่อหน้าเอกสาร
        </label>
        <input
          id="rename-page-title"
          value={renameTitle}
          onChange={(event) => setRenameTitle(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') void handleRename();
          }}
          className="input"
          autoFocus
        />
        {renameError && <p className="field-error">{renameError}</p>}
      </Modal>

      {/* ยืนยันการลบ */}
      <Modal
        open={!!deleteTarget}
        title="ลบหน้าเอกสาร"
        onClose={() => setDeleteTarget(null)}
        size="sm"
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={() => setDeleteTarget(null)}>
              ยกเลิก
            </button>
            <button type="button" className="btn-danger" disabled={deleting} onClick={() => void handleDelete()}>
              {deleting && <Loader2 size={15} className="animate-spin" />}
              ลบถาวร
            </button>
          </>
        }
      >
        <p className="text-sm leading-6 text-ink-600">
          ต้องการลบหน้า <span className="font-semibold text-ink-900">“{deleteTarget?.title}”</span>{' '}
          ใช่ไหม? Block ทั้งหมดจะถูกลบและกู้คืนไม่ได้
        </p>
      </Modal>

      <ShareModal
        open={!!shareTarget}
        pageId={shareTarget?.id ?? null}
        pageTitle={shareTarget?.title ?? ''}
        ownerId={shareTarget?.ownerId ?? 0}
        onClose={() => setShareTarget(null)}
      />
    </div>
  );
}
