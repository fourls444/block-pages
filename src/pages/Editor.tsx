import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  pointerWithin,
  DndContext,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  ExternalLink,
  FileText,
  Globe,
  GlobeLock,
  Loader2,
  Plus,
  Share2,
  X,
} from 'lucide-react';
import { BlockPicker } from '../components/BlockMenu';
import { BlockList, DropArea } from '../components/BlockItem';
import BlockView from '../components/BlockView';
import Modal from '../components/Modal';
import ShareModal from '../components/ShareModal';
import { getApiError } from '../services/api';
import { useEditorStore } from '../stores/editorStore';

const UNDO_TIMEOUT_MS = 10000;

// แยกการติดตามเนื้อหาออกจากแถบเครื่องมือและ DndContext ขณะพิมพ์
function DocumentBlocks({ readOnly = false }: { readOnly?: boolean }) {
  const nodes = useEditorStore(state => state.nodes);
  return readOnly ? <BlockView nodes={nodes} /> : <BlockList nodes={nodes} />;
}

export default function Editor() {
  const { id } = useParams();
  const pageId = Number(id);
  const navigate = useNavigate();

  const page = useEditorStore((state) => state.page);
  const loading = useEditorStore((state) => state.loading);
  const loadError = useEditorStore((state) => state.loadError);
  const saveState = useEditorStore((state) => state.saveState);
  const saveError = useEditorStore((state) => state.saveError);
  const conflict = useEditorStore((state) => state.conflict);
  const deleted = useEditorStore((state) => state.deleted);

  const load = useEditorStore((state) => state.load);
  const setTitle = useEditorStore((state) => state.setTitle);
  const addBlock = useEditorStore((state) => state.addBlock);
  const move = useEditorStore((state) => state.move);
  const undoDelete = useEditorStore((state) => state.undoDelete);
  const undo = useEditorStore((state) => state.undo);
  const redo = useEditorStore((state) => state.redo);
  const dismissDeleted = useEditorStore((state) => state.dismissDeleted);
  const saveNow = useEditorStore((state) => state.saveNow);
  const resolveConflictReload = useEditorStore((state) => state.resolveConflictReload);
  const resolveConflictOverwrite = useEditorStore((state) => state.resolveConflictOverwrite);

  const [pickerOpen, setPickerOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const readOnly = page?.role === 'viewer';

  // Undo/Redo ด้วยคีย์บอร์ด (Optional): Ctrl+Z / Ctrl+Shift+Z (หรือ Ctrl+Y)
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
      if (readOnly || shareOpen || conflict || pickerOpen || event.target instanceof HTMLInputElement) return;
      const key = event.key.toLowerCase();
      if (key === 'z') {
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
      } else if (key === 'y') {
        event.preventDefault();
        redo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [conflict, pickerOpen, readOnly, redo, shareOpen, undo]);

  useEffect(() => {
    if (Number.isInteger(pageId) && pageId > 0) void load(pageId);
    return () => {
      useEditorStore.getState().flush();
      useEditorStore.getState().reset();
    };
  }, [pageId, load]);

  useEffect(() => {
    if (!deleted) return;
    const timer = setTimeout(() => dismissDeleted(), UNDO_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [deleted, dismissDeleted]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 3500);
    return () => clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    if (!page) return;
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (useEditorStore.getState().dirty) {
        event.preventDefault();
        event.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', beforeUnload);
    return () => window.removeEventListener('beforeunload', beforeUnload);
  }, [page]);

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));

  const onDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (over && String(active.id) !== String(over.id)) {
      const placement = over.data.current?.placement ??
        ((active.rect.current.translated?.top ?? 0) > over.rect.top ? 'after' : 'before');
      if (!move(String(active.id), over.data.current?.parentId ?? String(over.id), placement)) {
        setNotice('ย้ายไม่ได้ กรุณาวางนอกบล็อกลูกของตัวเองและซ้อนไม่เกิน 3 ชั้น');
      }
    }
  };

  const handleTogglePublish = async () => {
    if (!page) return;
    setPublishing(true);
    try {
      await useEditorStore.getState().setPublished(!page.published);
      setNotice(!page.published ? `เผยแพร่แล้วที่ /p/${page.slug}` : 'เลิกเผยแพร่แล้ว');
    } catch (error) {
      setNotice(getApiError(error).message);
    } finally {
      setPublishing(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-10">
        <div className="mb-8 h-10 w-2/3 animate-pulse rounded-lg bg-paper-deep" />
        <div className="space-y-3">
          {[0, 1, 2, 3, 4].map((index) => (
            <div
              key={index}
              className={`h-5 animate-pulse rounded bg-paper-deep ${index % 2 === 0 ? 'w-full' : 'w-4/5'}`}
            />
          ))}
        </div>
      </div>
    );
  }

  if (loadError || !page) {
    return (
      <div className="flex min-h-screen items-center justify-center px-4">
        <div className="card w-full max-w-md p-8 text-center">
          <AlertTriangle className="mx-auto mb-3 text-danger" size={30} />
          <h1 className="text-lg font-semibold">เปิดหน้าเอกสารไม่ได้</h1>
          <p className="mt-2 text-sm text-ink-600">{loadError || 'ไม่พบหน้าเอกสารนี้'}</p>
          <div className="mt-5 flex justify-center gap-2">
            <button type="button" className="btn-secondary" onClick={() => navigate('/pages')}>
              กลับไปหน้ารายการ
            </button>
            <button type="button" className="btn-primary" onClick={() => void load(pageId)}>
              ลองใหม่
            </button>
          </div>
        </div>
      </div>
    );
  }

  const role = page.role;
  const isOwner = role === 'owner';

  return (
    <div className="min-h-screen bg-paper">
      <header className="sticky top-0 z-30 border-b border-line bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-2 px-3 py-3 sm:px-6">
          <button
            type="button"
            onClick={async () => {
              await saveNow();
              if (!useEditorStore.getState().dirty) navigate('/pages');
            }}
            className="icon-btn h-8 w-8"
            title="กลับไปหน้ารายการ"
            aria-label="กลับไปหน้ารายการ"
          >
            <ArrowLeft size={17} />
          </button>

          <div className="flex min-w-0 flex-1 items-center gap-1.5">
            <span className="hidden text-sm text-ink-500 sm:inline">เอกสาร /</span>
            <span className="truncate text-sm font-medium">{page.title || 'ไม่มีชื่อ'}</span>
          </div>

          <div className="flex items-center gap-2 text-xs" aria-live="polite">
            {saveState === 'saving' && (
              <span className="flex items-center gap-1.5 text-ink-500">
                <Loader2 size={12} className="animate-spin" /> กำลังบันทึก...
              </span>
            )}
            {saveState === 'saved' && (
              <span className="flex items-center gap-1.5 text-accent-600">
                <Check size={13} /> บันทึกแล้ว
              </span>
            )}
            {saveState === 'error' && (
              <span className="flex items-center gap-1.5 text-danger">
                <AlertTriangle size={12} /> บันทึกไม่สำเร็จ
              </span>
            )}
            {readOnly && (
              <span className="badge badge-warn px-2 py-1">อ่านอย่างเดียว</span>
            )}
          </div>

          {isOwner && (
            <>
              <button
                type="button"
                onClick={() => void handleTogglePublish()}
                aria-label={page.published ? 'เลิกเผยแพร่' : 'เผยแพร่'}
                disabled={publishing}
                className={page.published ? 'btn-secondary btn-sm' : 'btn-primary btn-sm'}
              >
                {publishing ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : page.published ? (
                  <GlobeLock size={14} />
                ) : (
                  <Globe size={14} />
                )}
                <span className="hidden sm:inline">{page.published ? 'เลิกเผยแพร่' : 'เผยแพร่'}</span>
              </button>
              <button
                type="button"
                aria-label="แชร์"
                onClick={() => setShareOpen(true)}
                className="btn-secondary btn-sm"
              >
                <Share2 size={14} /> <span className="hidden sm:inline">แชร์</span>
              </button>
            </>
          )}
        </div>
      </header>

      {notice && (
        <div className="mx-auto mt-3 max-w-3xl px-4">
          <div className="alert alert-success flex flex-wrap items-center gap-2">
            {notice}
            {page.published && notice.includes('/p/') && (
              <a
                href={`/p/${page.slug}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 font-medium underline underline-offset-2"
              >
                เปิดหน้า <ExternalLink size={13} />
              </a>
            )}
          </div>
        </div>
      )}

      {saveState === 'error' && (
        <div className="mx-auto mt-3 max-w-3xl px-4">
          <div
            role="alert"
            className="alert alert-error flex flex-wrap items-center justify-between gap-3"
          >
            <span>บันทึกไม่สำเร็จ: {saveError} — ข้อความยังอยู่ครบ</span>
            <button type="button" className="btn-secondary btn-sm" onClick={() => void saveNow()}>
              ลองใหม่
            </button>
          </div>
        </div>
      )}

      <main className="mx-auto max-w-4xl pb-32 sm:px-6 sm:pt-8">
        <div className="min-h-[78vh] bg-white px-2 py-7 sm:rounded-2xl sm:border sm:border-line sm:px-10 sm:py-12 sm:shadow-sm">
          <div className="mx-9 mb-6 border-b border-line pb-5 sm:mx-10">
            <div className="mb-4 flex items-center gap-2 text-sm text-ink-500">
              <FileText className="text-accent-600" size={19} />
              {page.published ? 'เผยแพร่แล้ว' : 'ฉบับร่าง'}
            </div>
            {readOnly ? (
              <h1 className="wrap-anywhere text-3xl font-bold">{page.title}</h1>
            ) : (
              <input
                title={page.title}
                value={page.title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="ชื่อหน้าเอกสาร"
                aria-label="ชื่อหน้าเอกสาร"
                className="w-full rounded text-2xl font-bold text-ink-900 outline-none focus:bg-paper sm:text-3xl"
              />
            )}
          </div>
          {readOnly ? (
            <DocumentBlocks readOnly />
          ) : (
            <DndContext sensors={sensors} collisionDetection={(args) => {
              // เมื่อพื้นที่ซ้อนกันให้เลือกช่องวางที่เล็กที่สุดก่อนบล็อกแม่
              const hits = pointerWithin(args);
              const height = (id: string | number) => args.droppableRects.get(id)?.height ?? Infinity;
              const zones = hits.filter(hit => hit.data?.droppableContainer.data.current?.placement);
              return zones.length ? zones : hits.sort((a, b) => height(a.id) - height(b.id));
            }} onDragEnd={onDragEnd}>
              <DocumentBlocks />
              <DropArea />
            </DndContext>
          )}

          {!readOnly && (
            <button
              type="button"
              onClick={() => setPickerOpen(true)}
              className="btn-ghost mt-5 ml-5 text-accent-700 sm:ml-7"
            >
              <Plus size={16} /> เพิ่มบล็อก
            </button>
          )}
          {!readOnly && pickerOpen && (
            <BlockPicker onPick={(type) => addBlock(null, type)} onClose={() => setPickerOpen(false)} />
          )}
        </div>
      </main>

      {/* แจ้งเตือนลบ Block พร้อมปุ่มเลิกทำ (Undo) */}
      {deleted && (
        <div className="fixed bottom-6 left-1/2 z-40 flex -translate-x-1/2 items-center gap-3 rounded-lg bg-ink-900 px-4 py-2.5 text-sm text-white shadow-[0_12px_32px_-12px_rgba(27,26,23,0.5)]">
          <span>ลบ Block แล้ว</span>
          <button
            type="button"
            onClick={undoDelete}
            className="font-semibold text-accent-200 underline underline-offset-2 transition-colors hover:text-white"
          >
            เลิกทำ
          </button>
          <button
            type="button"
            onClick={dismissDeleted}
            className="text-ink-400 transition-colors hover:text-white"
            aria-label="ปิดการแจ้งเตือน"
          >
            <X size={15} />
          </button>
        </div>
      )}

      {/* Dialog เมื่อ API ตอบ 409 Conflict: ไม่เขียนทับอัตโนมัติ */}
      <Modal
        open={!!conflict}
        title="มีการแก้ไขจากที่อื่น"
        onClose={() => undefined}
        closable={false}
        size="md"
        footer={
          <>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => void resolveConflictOverwrite()}
            >
              บันทึกของฉันทับ
            </button>
            <button type="button" className="btn-primary" onClick={() => void resolveConflictReload()}>
              โหลดฉบับล่าสุด (ทิ้งที่แก้ไว้)
            </button>
          </>
        }
      >
        <div className="space-y-3 text-sm text-ink-600">
          <p className="leading-6">
            {conflict?.message ??
              'หน้านี้ถูกแก้ไขจากที่อื่น ข้อมูลของคุณยังไม่ถูกบันทึกและไม่ถูกเขียนทับอัตโนมัติ'}
          </p>
          <div className="rounded-lg border border-line bg-paper px-3 py-2 font-mono text-[11px] text-ink-500">
            <p>เวอร์ชันล่าสุดบนเซิร์ฟเวอร์: {conflict?.version}</p>
            <p>ชื่อหน้าล่าสุด: {conflict?.title || '(ไม่มีชื่อ)'}</p>
          </div>
          {conflict?.block && (
            <div className="max-h-36 overflow-auto rounded-lg bg-accent-50 p-3 wrap-anywhere">
              <strong>ข้อมูลล่าสุดของบล็อกนี้</strong>
              <p className="whitespace-pre-wrap">{conflict.block.content.text ?? conflict.block.content.caption ?? conflict.block.type}</p>
            </div>
          )}
          <p className="leading-6">
            เลือก <span className="font-medium text-ink-900">โหลดฉบับล่าสุด</span> เพื่อใช้ข้อมูลจากเซิร์ฟเวอร์
            หรือ <span className="font-medium text-ink-900">บันทึกของฉันทับ</span> {conflict?.block ? 'เพื่อแทนที่เฉพาะบล็อกนี้' : 'เพื่อแทนที่เนื้อหาทั้งหน้าด้วยฉบับของคุณ'}
          </p>
        </div>
      </Modal>

      <ShareModal
        open={shareOpen}
        pageId={page.id}
        pageTitle={page.title}
        ownerId={page.ownerId}
        onClose={() => setShareOpen(false)}
      />
    </div>
  );
}
