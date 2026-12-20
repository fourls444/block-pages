import { useState } from 'react';
import Modal from './Modal';
import { Newspaper, ChevronRight, IndentDecrease, IndentIncrease, Trash2, Ellipsis, Type, Heading1, Heading2, Heading3, ListChecks, Image } from 'lucide-react';
import type { BlockType } from '../types';
import { BLOCK_TYPE_OPTIONS } from '../utils/blockTree';

const icons = { post: Newspaper, toggle: ChevronRight, paragraph: Type, heading1: Heading1, heading2: Heading2, heading3: Heading3,
  checklist: ListChecks, image: Image };

export function BlockPicker({ onPick, onClose }: {
  onPick: (type: BlockType) => void;
  onClose: () => void;
}) {
  return (
    <Modal open title="เลือกชนิดบล็อก" onClose={onClose} size="sm">
      <div className="grid grid-cols-2 gap-2">
        {BLOCK_TYPE_OPTIONS.map(({ value, label }) => {
          const Icon = icons[value];
          return (
            <button key={value} type="button" className="btn-secondary justify-start py-3"
              onClick={() => { onClose(); onPick(value); }}>
              <Icon size={18} className="text-accent-600" /> {label}
            </button>
          );
        })}
      </div>
    </Modal>
  );
}

interface BlockMenuProps {
  type: BlockType;
  lockedType: boolean;
  canIndent: boolean;
  canOutdent: boolean;
  onChangeType: (type: BlockType) => void;
  onIndent: () => void;
  onOutdent: () => void;
  onDelete: () => void;
}

/** แถบเครื่องมือของแต่ละ Block: เปลี่ยนชนิด, ย่อ/ลดระดับ, ลบ */
export default function BlockMenu({
  type,
  lockedType,
  canIndent,
  canOutdent,
  onChangeType,
  onIndent,
  onOutdent,
  onDelete,
}: BlockMenuProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="icon-btn size-8" title="จัดการบล็อก"
        aria-label="จัดการบล็อก" onClick={() => setOpen(true)}>
        <Ellipsis size={18} />
      </button>
      <Modal open={open} title="จัดการบล็อก" onClose={() => setOpen(false)} size="sm">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm">ชนิดบล็อก</span>
          <select
            disabled={lockedType}
          value={type}
            onChange={(event) => { onChangeType(event.target.value as BlockType); setOpen(false); }}
            aria-label="ชนิด Block"
            className="input flex-1 text-ink-600 outline-none transition-colors hover:bg-paper-deep"
          >
            {BLOCK_TYPE_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <div className="w-full" />
          <button
            type="button"
            onClick={() => { setOpen(false); onIndent(); }}
            disabled={!canIndent}
            title="ย่อเป็น Block ย่อยของ Block ด้านบน"
            aria-label="ย่อเป็น Block ย่อย"
            className="btn-secondary"
          >
            <IndentIncrease size={14} /> ย่อเข้า
          </button>
          <button
            type="button"
            onClick={() => { setOpen(false); onOutdent(); }}
            disabled={!canOutdent}
            title="ลดระดับออกมาเป็น Block หลัก"
            aria-label="ลดระดับ Block"
            className="btn-secondary"
          >
            <IndentDecrease size={14} /> ลดระดับ
          </button>
          <button
            type="button"
            onClick={onDelete}
            title="ลบ Block"
            aria-label="ลบ Block"
            className="btn-ghost text-danger"
          >
            <Trash2 size={14} /> ลบ
          </button>
        </div>
      </Modal>
    </>
  );
}
