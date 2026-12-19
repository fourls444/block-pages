import { memo, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { GripVertical, ImagePlus, Loader2, Plus } from 'lucide-react';
import { getApiError, uploadsApi } from '../services/api';
import { useEditorStore } from '../stores/editorStore';
import type { BlockNode } from '../types';
import { flattenTree } from '../utils/blockTree';
import BlockMenu from './BlockMenu';
import BlockView from './BlockView';

/** รายการ Block พี่น้องในกลุ่มเดียวกัน รองรับลากเรียงลำดับ */
export function BlockList({ nodes, hasParent = false }: { nodes: BlockNode[]; hasParent?: boolean }) {
  return (
    <SortableContext items={nodes.map((node) => node.id)} strategy={verticalListSortingStrategy}>
      <div className="space-y-1">
        {nodes.map((node, index) => (
          <BlockItem key={node.id} node={node} index={index} hasParent={hasParent} />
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
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [value]);

  return (
    <textarea
      ref={setRef}
      rows={1}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      onKeyDown={onKeyDown}
      placeholder={placeholder}
      className={`block w-full resize-none overflow-hidden bg-transparent outline-none placeholder:text-ink-300 ${
        className ?? ''
      }`}
    />
  );
}

/** ตัวแก้ไข Block รูปภาพ: วาง URL หรืออัปโหลดไฟล์ (ไม่เกิน 2 MB) */
function ImageBlockEditor({ node }: { node: BlockNode }) {
  const setBlockContent = useEditorStore((state) => state.setBlockContent);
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
    setUploading(true);
    setError(null);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
      });
      const uploaded = await uploadsApi.upload(dataUrl);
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
          className="input min-w-0 flex-1 !py-1.5 text-sm"
        />
        <label className="btn-secondary cursor-pointer !py-1.5">
          {uploading ? <Loader2 size={14} className="animate-spin" /> : <ImagePlus size={14} />}
          {uploading ? 'กำลังอัปโหลด...' : 'อัปโหลดรูป'}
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
        className="input !py-1.5 text-sm"
      />
    </div>
  );
}

interface BlockItemProps {
  node: BlockNode;
  index: number;
  hasParent: boolean;
}

const BlockItem = memo(function BlockItem({ node, index, hasParent }: BlockItemProps) {
  const readOnly = useEditorStore((state) => state.page?.role === 'viewer');
  const addBlock = useEditorStore((state) => state.addBlock);
  const setBlockContent = useEditorStore((state) => state.setBlockContent);
  const setBlockType = useEditorStore((state) => state.setBlockType);
  const deleteBlock = useEditorStore((state) => state.deleteBlock);
  const indent = useEditorStore((state) => state.indent);
  const outdent = useEditorStore((state) => state.outdent);
  const focused = useEditorStore((state) => state.focusBlockId === node.id);
  const canIndent = index > 0;
  const canOutdent = hasParent;

  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: node.id,
    disabled: readOnly,
  });
  const style = { transform: CSS.Transform.toString(transform), transition };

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
    case 'heading1':
      content = (
        <AutoTextarea
          {...textProps}
          placeholder="หัวข้อ 1"
          className="py-0.5 text-3xl font-bold leading-tight tracking-tight text-ink-900"
        />
      );
      break;
    case 'heading2':
      content = (
        <AutoTextarea
          {...textProps}
          placeholder="หัวข้อ 2"
          className="py-0.5 text-2xl font-bold leading-tight tracking-tight text-ink-900"
        />
      );
      break;
    case 'heading3':
      content = (
        <AutoTextarea
          {...textProps}
          placeholder="หัวข้อ 3"
          className="py-0.5 text-xl font-semibold leading-snug text-ink-900"
        />
      );
      break;
    case 'quote':
      content = (
        <div className="border-l-2 border-accent-300 pl-4">
          <AutoTextarea {...textProps} placeholder="ข้อความอ้างอิง" className="italic leading-7 text-ink-600" />
        </div>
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
    case 'code':
      content = (
        <div className="overflow-hidden rounded-lg bg-ink-900">
          <div className="border-b border-white/10 px-3 py-1.5">
            <input
              value={node.content.language ?? ''}
              onChange={(event) =>
                setBlockContent(node.id, { ...node.content, language: event.target.value })
              }
              placeholder="ภาษา เช่น js, ts"
              className="w-36 bg-transparent font-mono text-[11px] text-ink-400 outline-none placeholder:text-ink-500"
            />
          </div>
          <textarea
            value={text}
            onChange={(event) => changeText(event.target.value)}
            rows={3}
            placeholder="เขียนโค้ดที่นี่..."
            className="block w-full resize-y bg-transparent px-3 py-3 font-mono text-[13px] leading-6 text-paper outline-none placeholder:text-ink-500"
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
          placeholder="พิมพ์ข้อความ... (Enter ขึ้น Block ใหม่)"
          className="text-[15px] leading-7 text-ink-800"
        />
      );
  }

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`group relative rounded-lg px-1 transition-colors hover:bg-paper/70 ${
        isDragging ? 'z-10 opacity-80' : ''
      }`}
    >
      <div className="flex items-start gap-1">
        <div className="flex shrink-0 flex-col items-center gap-0.5 pt-1.5 md:opacity-0 md:transition-opacity md:group-hover:opacity-100 md:group-focus-within:opacity-100">
          <button
            type="button"
            {...attributes}
            {...listeners}
            title="ลากเพื่อเรียงลำดับ"
            aria-label="ลากเพื่อเรียงลำดับ Block"
            className="cursor-grab touch-none rounded p-0.5 text-ink-300 transition-colors hover:bg-paper-deep hover:text-ink-600 active:cursor-grabbing"
          >
            <GripVertical size={16} />
          </button>
          <button
            type="button"
            onClick={() => addBlock(node.id)}
            title="เพิ่ม Block ด้านล่าง"
            aria-label="เพิ่ม Block ด้านล่าง"
            className="rounded p-0.5 text-ink-300 transition-colors hover:bg-paper-deep hover:text-ink-600"
          >
            <Plus size={16} />
          </button>
        </div>

        <div className="min-w-0 flex-1 py-0.5">{content}</div>

        <div className="shrink-0 pt-1 md:opacity-0 md:transition-opacity md:group-hover:opacity-100 md:group-focus-within:opacity-100">
          <BlockMenu
            type={node.type}
            canIndent={canIndent}
            canOutdent={canOutdent}
            onChangeType={(type) => setBlockType(node.id, type)}
            onIndent={() => indent(node.id)}
            onOutdent={() => outdent(node.id)}
            onDelete={() => deleteBlock(node.id)}
          />
        </div>
      </div>

      {node.children.length > 0 && (
        <div className="ml-3 mt-1 border-l border-line pl-4">
          <BlockList nodes={node.children} hasParent />
        </div>
      )}
    </div>
  );
});

export default BlockItem;
