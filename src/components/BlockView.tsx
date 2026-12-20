import type { ReactNode } from 'react';
import { Check } from 'lucide-react';
import { formatDateTime } from '../utils/format';
import type { BlockNode } from '../types';

export function Post({ node, children }: { node: BlockNode; children: ReactNode }) {
  return (
    <article className="rounded-xl border border-accent-100 bg-accent-50/50 p-4 wrap-anywhere">
      <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-ink-500">
        <span className="font-semibold text-accent-700">{node.content.author || 'โพสต์ใหม่'}</span>
        <time dateTime={node.content.createdAt}>{formatDateTime(node.content.createdAt)}</time>
      </div>
      {children}
    </article>
  );
}

/** แสดง Block แบบอ่านอย่างเดียว ใช้ทั้งหน้า Public และโหมด Viewer */
export default function BlockView({ nodes }: { nodes: BlockNode[] }) {
  return (
    <div className="space-y-3">
      {nodes.map((node) => (
        <BlockViewItem key={node.id} node={node} />
      ))}
    </div>
  );
}

function BlockViewItem({ node }: { node: BlockNode }) {
  const text = node.content.text ?? '';
  let body: ReactNode = null;

  switch (node.type) {
    case 'toggle':
      return (
        <details className="wrap-anywhere">
          <summary className="cursor-pointer font-semibold marker:text-accent-600">{text || 'หัวข้อย่อย'}</summary>
          <div className="mt-2 border-l border-accent-100 pl-4"><BlockView nodes={node.children} /></div>
        </details>
      );
    case 'post':
      body = <Post node={node}><p className="whitespace-pre-wrap">{text}</p></Post>;
      break;
    case 'heading1':
      body = text ? (
        <h1 className="mt-4 text-[28px] font-semibold leading-tight tracking-tight text-ink-900">{text}</h1>
      ) : null;
      break;
    case 'heading2':
      body = text ? (
        <h2 className="mt-3 text-[22px] font-semibold leading-tight tracking-tight text-ink-900">{text}</h2>
      ) : null;
      break;
    case 'heading3':
      body = text ? <h3 className="mt-2 text-lg font-semibold leading-snug text-ink-900">{text}</h3> : null;
      break;
    case 'checklist':
      body = (
        <div className="flex items-start gap-3">
          <span
            className={`mt-0.5 flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-[5px] border transition ${
              node.content.checked
                ? 'border-accent-600 bg-accent-600 text-white'
                : 'border-line-strong bg-white'
            }`}
          >
            {node.content.checked && <Check size={12} strokeWidth={3} />}
          </span>
          <span className={node.content.checked ? 'text-ink-400 line-through' : 'text-ink-800'}>
            {text}
          </span>
        </div>
      );
      break;
    case 'image':
      body = node.content.url ? (
        <figure className="overflow-hidden rounded-lg border border-line bg-paper">
          <img
            src={node.content.url}
            alt={node.content.caption ?? ''}
            className="mx-auto max-h-[480px] w-full object-contain"
          />
          {node.content.caption && (
            <figcaption className="border-t border-line px-3 py-2 text-center text-xs text-ink-500">
              {node.content.caption}
            </figcaption>
          )}
        </figure>
      ) : null;
      break;
    default:
      body = text ? <p className="whitespace-pre-wrap text-[15px] leading-7 text-ink-700">{text}</p> : null;
  }

  return (
    <div>
      {body}
      {node.children.length > 0 && (
        <div className="ml-3 mt-2 border-l border-line pl-4">
          <BlockView nodes={node.children} />
        </div>
      )}
    </div>
  );
}
