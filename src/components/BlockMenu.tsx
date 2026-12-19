import { IndentDecrease, IndentIncrease, Trash2 } from 'lucide-react';
import type { BlockType } from '../types';
import { BLOCK_TYPE_OPTIONS } from '../utils/blockTree';

interface BlockMenuProps {
  type: BlockType;
  canIndent: boolean;
  canOutdent: boolean;
  onChangeType: (type: BlockType) => void;
  onIndent: () => void;
  onOutdent: () => void;
  onDelete: () => void;
}

const toolButton =
  'rounded-md p-1 text-ink-400 transition-colors hover:bg-paper-deep hover:text-ink-700 disabled:opacity-30';

/** แถบเครื่องมือของแต่ละ Block: เปลี่ยนชนิด, ย่อ/ลดระดับ, ลบ */
export default function BlockMenu({
  type,
  canIndent,
  canOutdent,
  onChangeType,
  onIndent,
  onOutdent,
  onDelete,
}: BlockMenuProps) {
  return (
    <div className="flex items-center gap-0.5 rounded-lg border border-line bg-white p-1">
      <select
        value={type}
        onChange={(event) => onChangeType(event.target.value as BlockType)}
        aria-label="ชนิด Block"
        className="h-7 cursor-pointer rounded-md bg-transparent px-1 text-xs text-ink-600 outline-none transition-colors hover:bg-paper-deep"
      >
        {BLOCK_TYPE_OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      <button
        type="button"
        onClick={onIndent}
        disabled={!canIndent}
        title="ย่อเป็น Block ย่อยของ Block ด้านบน"
        aria-label="ย่อเป็น Block ย่อย"
        className={toolButton}
      >
        <IndentIncrease size={14} />
      </button>
      <button
        type="button"
        onClick={onOutdent}
        disabled={!canOutdent}
        title="ลดระดับออกมาเป็น Block หลัก"
        aria-label="ลดระดับ Block"
        className={toolButton}
      >
        <IndentDecrease size={14} />
      </button>
      <button
        type="button"
        onClick={onDelete}
        title="ลบ Block"
        aria-label="ลบ Block"
        className="rounded-md p-1 text-ink-400 transition-colors hover:bg-[#fbf1ef] hover:text-[#a93226]"
      >
        <Trash2 size={14} />
      </button>
    </div>
  );
}
