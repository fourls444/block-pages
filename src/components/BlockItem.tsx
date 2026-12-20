import { memo, useMemo, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useDroppable } from '@dnd-kit/core';
import { MAX_DEPTH } from '../utils/depth';
import { ChevronRight, GripVertical, ImagePlus, Loader2, Plus } from 'lucide-react';
import { getApiError, uploadsApi } from '../services/api';
import { useEditorStore } from '../stores/editorStore';
import type { BlockNode } from '../types';
import { flattenTree } from '../utils/blockTree';
import BlockMenu, { BlockPicker } from './BlockMenu';
import BlockView, { Post } from './BlockView';

/** รายการ Block พี่น้องในกลุ่มเดียวกัน รองรับลากเรียงลำดับ */
export function DropArea({ parentId }: { parentId?: string }) {
  const { setNodeRef, isOver, active } = useDroppable({
    id: parentId ? `inside:${parentId}` : 'root:end',
    data: { parentId, placement: parentId ? 'inside' : 'root' },
  });

  return (
    <div ref={setNodeRef} hidden={!active} className={`my-2 rounded-lg border border-dashed p-3 text-center text-sm
      ${isOver ? 'border-accent-500 bg-accent-100 text-accent-800' : 'border-accent-200 text-accent-600'}`}>
      {parentId ? 'วางในหัวข้อนี้' : 'วางท้ายเอกสาร'}
    </div>
  );
}

export function BlockList({ nodes, depth = 1 }: { nodes: BlockNode[]; depth?: number }) {
  // คงรายการ id เดิมระหว่างพิมพ์ เพื่อไม่ให้ทุกแถวรับ context ใหม่
  const order = JSON.stringify(nodes.map(node => node.id));
  const ids = useMemo<string[]>(() => JSON.parse(order), [order]);
  return (
    <SortableContext items={ids} strategy={verticalListSortingStrategy}>
      <div className="space-y-1">
        {nodes.map((node, index) => (
          <BlockItem key={node.id} node={node} depth={depth} canIndent={depth < MAX_DEPTH && nodes[index - 1]?.type === 'toggle'} />
        ))}
      </div>
    </SortableContext>
  );
}

interface AutoTextareaProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
  inputRef?: { current: HTMLTextAreaElement | null };
  onKeyDown?: (event: KeyboardEvent<HTMLTextAreaElement>) => void;
}

/** ช่องกรอกที่สูงตามเนื้อหาอัตโนมัติ */
function AutoTextarea({ value, onChange, placeholder, className, inputRef, onKeyDown }: AutoTextareaProps) {
  const innerRef = useRef<HTMLTextAreaElement | null>(null);
  const setRef = (el: HTMLTextAreaElement | null) => {
    innerRef.current = el;
    if (inputRef) inputRef.current = el;
  };

  useEffect(() => {
    const el = innerRef.current;
    if (!el || window.CSS.supports('field-sizing', 'content')) return;
    // ปรับความสูงอีกครั้งเมื่อหมุนจอหรือฟอนต์ไทยโหลดเสร็จ
    const fit = () => {
      el.style.height = 'auto';
      el.style.height = `${el.scrollHeight}px`;
    };
    fit();
    let width = el.clientWidth;
    const observer = new ResizeObserver(() => {
      if (width === el.clientWidth) return;
      width = el.clientWidth;
      fit();
    });
    observer.observe(el);
    document.fonts.addEventListener('loadingdone', fit);
    return () => {
      observer.disconnect();
      document.fonts.removeEventListener('loadingdone', fit);
    };
  }, [value]);

  return (
    <textarea
      ref={setRef}
      rows={1}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      onKeyDown={onKeyDown}
      placeholder={placeholder}
      className={`block w-full resize-none [field-sizing:content] overflow-hidden bg-transparent outline-none placeholder:text-ink-400 ${
        className ?? ''
      }`}
    />
  );
}

/** ตัวแก้ไข Block รูปภาพ: วาง URL หรืออัปโหลดไฟล์ (ไม่เกิน 2 MB) */
function ImageBlockEditor({ node }: { node: BlockNode }) {
  const setBlockContent = useEditorStore((state) => state.setBlockContent);
  const [progress, setProgress] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const url = node.content.url ?? '';
  const caption = node.content.caption ?? '';

  const onFile = async (file: File | null) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('กรุณาเลือกไฟล์รูปภาพ');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setError('รูปต้องมีขนาดไม่เกิน 2 MB');
      return;
    }
    setProgress(0);
    setUploading(true);
    setError(null);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
      });
      const uploaded = await uploadsApi.upload(dataUrl, setProgress);
      setBlockContent(node.id, { ...node.content, url: uploaded });
    } catch (err) {
      setError(getApiError(err).message);
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="space-y-2">
      {url ? (
        <div className="overflow-hidden rounded-lg border border-line bg-paper">
          <img src={url} alt={caption || 'รูปภาพ'} className="max-h-96 w-full object-contain" />
        </div>
      ) : (
        <div className="flex h-28 items-center justify-center rounded-lg border border-dashed border-line-strong bg-paper text-sm text-ink-400">
          ยังไม่มีรูป
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <input
          value={url.startsWith('data:') ? '' : url}
          onChange={(event) => setBlockContent(node.id, { ...node.content, url: event.target.value })}
          placeholder="วาง URL รูปภาพ"
          className="input input-sm min-w-0 flex-1"
        />
        <label className="btn-secondary btn-sm cursor-pointer">
          {uploading ? <Loader2 size={14} className="animate-spin" /> : <ImagePlus size={14} />}
          {uploading ? `กำลังอัปโหลด ${progress}%` : 'อัปโหลดรูป'}
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            className="hidden"
            disabled={uploading}
            onChange={(event) => {
              void onFile(event.target.files?.[0] ?? null);
              event.target.value = '';
            }}
          />
        </label>
      </div>
      {error && <p className="field-error">{error}</p>}
      <input
        value={caption}
        onChange={(event) => setBlockContent(node.id, { ...node.content, caption: event.target.value })}
        placeholder="คำบรรยายรูป (ไม่บังคับ)"
        className="input input-sm"
      />
    </div>
  );
}

interface BlockItemProps {
  node: BlockNode;
  depth: number;
  canIndent: boolean;
}

const BlockItem = memo(function BlockItem({ node, depth, canIndent }: BlockItemProps) {
  const readOnly = useEditorStore((state) => state.page?.role === 'viewer');
  const addBlock = useEditorStore((state) => state.addBlock);
  const setBlockContent = useEditorStore((state) => state.setBlockContent);
  const setBlockType = useEditorStore((state) => state.setBlockType);
  const deleteBlock = useEditorStore((state) => state.deleteBlock);
  const indent = useEditorStore((state) => state.indent);
  const outdent = useEditorStore((state) => state.outdent);
  const focused = useEditorStore((state) => state.focusBlockId === node.id);
  const [picker, setPicker] = useState<'add' | 'change' | 'child' | null>(null);
  const [expanded, setExpanded] = useState(true);
  const toggle = node.type === 'toggle';
  const canOutdent = depth > 1;

  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: node.id,
    disabled: readOnly,
  });
  // อย่าเลื่อน Toggle ที่เป็นเป้าวางตามการเรียงชั่วคราวของ sortable
  const style = isDragging ? { transform: CSS.Transform.toString(transform), transition } : undefined;

  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  useEffect(() => {
    if (focused && inputRef.current) {
      inputRef.current.focus();
      useEditorStore.getState().clearFocus();
    }
  }, [focused, node.id]);

  // โหมด Viewer: แสดงแบบอ่านอย่างเดียว ไม่มีเครื่องมือแก้ไขใด ๆ
  if (readOnly) {
    return <BlockView nodes={[node]} />;
  }

  const text = node.content.text ?? '';
  const changeText = (value: string) => setBlockContent(node.id, { ...node.content, text: value });

  // ย้ายโฟกัสไป Block ก่อนหน้า/ถัดไปตามลำดับบนหน้าจอ (ข้าม Block รูปภาพที่ไม่มีช่องข้อความ)
  const moveFocus = (direction: -1 | 1) => {
    const store = useEditorStore.getState();
    const editable = flattenTree(store.nodes).filter((block) => block.type !== 'image');
    const at = editable.findIndex((block) => block.id === node.id);
    const target = editable[at + direction];
    if (target) store.focusBlock(target.id);
  };

  const onTextKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === '/' && !node.children.length && !text && !event.ctrlKey && !event.metaKey) {
      event.preventDefault();
      setPicker('change');
      return;
    }
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      addBlock(node.id, node.type === 'checklist' ? 'checklist' : 'paragraph');
      return;
    }
    if (event.key === 'Backspace' && text === '' && node.children.length === 0) {
      event.preventDefault();
      if (node.type !== 'paragraph') setBlockType(node.id, 'paragraph');
      else deleteBlock(node.id);
    }
    // Tab / Shift+Tab: ย่อหรือลดระดับ Block (Keyboard Navigation)
    if (event.key === 'Tab') {
      event.preventDefault();
      if (event.shiftKey) outdent(node.id);
      else indent(node.id);
      return;
    }
    // ลูกศรขึ้น/ลง: ย้ายไป Block ข้างเคียงเมื่อ caret อยู่หัวหรือท้ายข้อความ
    if (event.key === 'ArrowUp' && event.currentTarget.selectionStart === 0 && event.currentTarget.selectionEnd === 0) {
      event.preventDefault();
      moveFocus(-1);
      return;
    }
    if (
      event.key === 'ArrowDown' &&
      event.currentTarget.selectionStart === text.length &&
      event.currentTarget.selectionEnd === text.length
    ) {
      event.preventDefault();
      moveFocus(1);
    }
  };

  const textProps = {
    value: text,
    onChange: changeText,
    inputRef,
    onKeyDown: onTextKeyDown,
  };

  let content: React.ReactNode = null;
  switch (node.type) {
    case 'post':
      content = <Post node={node}><AutoTextarea {...textProps} placeholder="เขียนโพสต์…" className="leading-7" /></Post>;
      break;
    case 'toggle':
      content = (
        <div className="flex items-start gap-1 rounded-lg bg-paper p-1">
          <button type="button" aria-label={expanded ? 'พับหัวข้อ' : 'กางหัวข้อ'} aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)} className="icon-btn size-8 text-accent-600">
            <ChevronRight size={18} className={expanded ? 'rotate-90' : ''} />
          </button>
          <AutoTextarea {...textProps} placeholder="หัวข้อย่อย" className="min-w-0 py-1 font-semibold" />
        </div>
      );
      break;
    case 'heading1':
      content = (
        <AutoTextarea
          {...textProps}
          placeholder="หัวข้อ 1"
          className="py-0.5 text-2xl sm:text-3xl font-bold leading-snug tracking-tight text-ink-900"
        />
      );
      break;
    case 'heading2':
      content = (
        <AutoTextarea
          {...textProps}
          placeholder="หัวข้อ 2"
          className="py-0.5 text-xl sm:text-2xl font-bold leading-snug tracking-tight text-ink-900"
        />
      );
      break;
    case 'heading3':
      content = (
        <AutoTextarea
          {...textProps}
          placeholder="หัวข้อ 3"
          className="py-0.5 text-lg sm:text-xl font-semibold leading-snug text-ink-900"
        />
      );
      break;
    case 'checklist':
      content = (
        <div className="flex items-start gap-3">
          <input
            type="checkbox"
            checked={!!node.content.checked}
            onChange={(event) =>
              setBlockContent(node.id, { ...node.content, checked: event.target.checked })
            }
            aria-label="ทำเครื่องหมายรายการ"
            className="mt-1.5 h-4 w-4 shrink-0 rounded border-line-strong accent-accent-600"
          />
          <AutoTextarea
            {...textProps}
            placeholder="รายการที่ต้องทำ"
            className={`text-[15px] leading-7 ${
              node.content.checked ? 'text-ink-400 line-through' : 'text-ink-800'
            }`}
          />
        </div>
      );
      break;
    case 'image':
      content = <ImageBlockEditor node={node} />;
      break;
    default:
      content = (
        <AutoTextarea
          {...textProps}
          placeholder="พิมพ์ข้อความ หรือกด / เพื่อเลือกบล็อก"
          className="text-[15px] leading-7 text-ink-800"
        />
      );
  }

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`relative rounded-lg px-1 transition-colors hover:bg-paper/70 ${
        isDragging ? 'z-10 opacity-80' : ''
      }`}
    >
      <div className="group flex items-start gap-1 sm:-ml-6">
        <div className="flex shrink-0 items-center pt-1 max-sm:flex-col md:pointer-fine:opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
          <button
            type="button"
            {...attributes}
            {...listeners}
            title="ลากเพื่อเรียงลำดับ"
            aria-label="ลากเพื่อเรียงลำดับ Block"
            className="icon-btn h-6 w-7 cursor-grab touch-none active:cursor-grabbing"
          >
            <GripVertical size={16} />
          </button>
          <button
            type="button"
            onClick={() => setPicker('add')}
            title="เพิ่ม Block ด้านล่าง"
            aria-label="เพิ่ม Block ด้านล่าง"
            className="icon-btn h-6 w-7"
          >
            <Plus size={16} />
          </button>
        </div>

        <div className="min-w-0 flex-1 py-0.5">{content}</div>

        <div className="shrink-0 pt-1 md:pointer-fine:opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
          <BlockMenu
            type={node.type}
            lockedType={toggle && !!node.children.length}
            canIndent={canIndent}
            canOutdent={canOutdent}
            onChangeType={(type) => setBlockType(node.id, type)}
            onIndent={() => indent(node.id)}
            onOutdent={() => outdent(node.id)}
            onDelete={() => deleteBlock(node.id)}
          />
        </div>
      </div>

      {picker && (
        <BlockPicker onClose={() => setPicker(null)} onPick={(type) => {
          if (picker === 'child') useEditorStore.getState().addChild(node.id, type);
          else if (picker === 'add') addBlock(node.id, type);
          else {
            setBlockType(node.id, type);
            if (type !== 'image') useEditorStore.getState().focusBlock(node.id);
          }
        }} />
      )}
      {((toggle && expanded) || (!toggle && node.children.length > 0)) && (
        <div className="mt-1 border-l-2 border-accent-100 pl-1 sm:ml-10 sm:pl-4">
          <BlockList nodes={node.children} depth={depth + 1} />
          {toggle && depth < MAX_DEPTH && (
            <button type="button" className="btn-ghost btn-sm ml-5 text-accent-600" onClick={() => setPicker('child')}>
              <Plus size={14} /> เพิ่มบล็อกย่อย
            </button>
          )}
        </div>
      )}
      {toggle && depth < MAX_DEPTH && <DropArea parentId={node.id} />}
    </div>
  );
});

export default BlockItem;
