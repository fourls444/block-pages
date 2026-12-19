import type { Block, BlockContent, BlockNode, BlockType } from '../types';

export const BLOCK_TYPE_OPTIONS: { value: BlockType; label: string }[] = [
  { value: 'paragraph', label: 'ข้อความ' },
  { value: 'heading1', label: 'หัวข้อ 1' },
  { value: 'heading2', label: 'หัวข้อ 2' },
  { value: 'heading3', label: 'หัวข้อ 3' },
  { value: 'checklist', label: 'Checklist' },
  { value: 'quote', label: 'Quote' },
  { value: 'code', label: 'Code' },
  { value: 'image', label: 'รูปภาพ' },
];

export function newBlockId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `b-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function defaultContent(type: BlockType): BlockContent {
  switch (type) {
    case 'checklist':
      return { text: '', checked: false };
    case 'image':
      return { url: '', caption: '' };
    case 'code':
      return { text: '', language: '' };
    default:
      return { text: '' };
  }
}

export function createBlock(type: BlockType = 'paragraph', parentId: string | null = null): BlockNode {
  return {
    id: newBlockId(),
    parentId,
    type,
    content: defaultContent(type),
    position: 0,
    children: [],
  };
}

/** แปลง Block แบบแบนจาก API เป็นโครงสร้างต้นไม้ตาม parentId และเรียงตาม position */
export function buildTree(blocks: Block[]): BlockNode[] {
  const nodes = new Map<string, BlockNode>();
  for (const block of blocks) nodes.set(block.id, { ...block, children: [] });

  const roots: BlockNode[] = [];
  for (const node of nodes.values()) {
    const parent = node.parentId ? nodes.get(node.parentId) : undefined;
    if (parent && parent.id !== node.id) parent.children.push(node);
    else roots.push(node);
  }

  const sortRecursive = (list: BlockNode[]) => {
    list.sort((a, b) => a.position - b.position);
    for (const node of list) sortRecursive(node.children);
  };
  sortRecursive(roots);
  return roots;
}

/** แปลงต้นไม้กลับเป็นรายการแบนสำหรับส่ง API (ลำดับในอาร์เรย์คือลำดับของพี่น้องแต่ละกลุ่ม) */
export function flattenTree(nodes: BlockNode[], parentId: string | null = null, out: Block[] = []): Block[] {
  nodes.forEach((node, index) => {
    out.push({
      id: node.id,
      parentId,
      type: node.type,
      content: node.content,
      position: index,
    });
    flattenTree(node.children, node.id, out);
  });
  return out;
}

export interface NodeLocation {
  parentId: string | null;
  index: number;
  siblings: BlockNode[];
}

export function findNode(nodes: BlockNode[], id: string): BlockNode | null {
  for (const node of nodes) {
    if (node.id === id) return node;
    const child = findNode(node.children, id);
    if (child) return child;
  }
  return null;
}

export function locateNode(nodes: BlockNode[], id: string, parentId: string | null = null): NodeLocation | null {
  const index = nodes.findIndex((node) => node.id === id);
  if (index >= 0) return { parentId, index, siblings: nodes };
  for (const node of nodes) {
    const found = locateNode(node.children, id, node.id);
    if (found) return found;
  }
  return null;
}

// อัปเดต Block โดยคง reference ของ Branch ที่ไม่เปลี่ยนไว้ เพื่อลดการ re-render
// (สำคัญเมื่อหน้ามี Block หลายร้อยรายการ)
export function updateBlockInTree(
  nodes: BlockNode[],
  id: string,
  patch: Partial<Pick<BlockNode, 'type' | 'content'>>,
): BlockNode[] {
  const walk = (list: BlockNode[]): BlockNode[] => {
    let changed = false;
    const out = list.map((node) => {
      if (node.id === id) {
        changed = true;
        return { ...node, ...patch };
      }
      const children = walk(node.children);
      if (children === node.children) return node;
      changed = true;
      return { ...node, children };
    });
    return changed ? out : list;
  };
  return walk(nodes);
}

export function removeNode(nodes: BlockNode[], id: string): { nodes: BlockNode[]; removed: BlockNode | null } {
  let removed: BlockNode | null = null;
  const walk = (list: BlockNode[]): BlockNode[] => {
    const out: BlockNode[] = [];
    for (const node of list) {
      if (node.id === id && removed === null) {
        removed = node;
        continue;
      }
      out.push({ ...node, children: walk(node.children) });
    }
    return out;
  };
  const next = walk(nodes);
  return { nodes: removed ? next : nodes, removed };
}

export function insertNodeAt(
  nodes: BlockNode[],
  parentId: string | null,
  index: number,
  node: BlockNode,
): BlockNode[] {
  const clone: BlockNode = { ...node, parentId };
  if (parentId === null) {
    const copy = [...nodes];
    copy.splice(Math.min(Math.max(index, 0), copy.length), 0, clone);
    return copy;
  }
  const walk = (list: BlockNode[]): BlockNode[] =>
    list.map((item) => {
      if (item.id === parentId) {
        const children = [...item.children];
        children.splice(Math.min(Math.max(index, 0), children.length), 0, clone);
        return { ...item, children };
      }
      return { ...item, children: walk(item.children) };
    });
  return walk(nodes);
}

/** แทรก Block ต่อจาก Block ที่ระบุ (afterId = null คือต่อท้ายระดับบนสุด) */
export function insertAfter(nodes: BlockNode[], afterId: string | null, node: BlockNode): BlockNode[] {
  if (!afterId) return insertNodeAt(nodes, null, nodes.length, node);
  const loc = locateNode(nodes, afterId);
  if (!loc) return insertNodeAt(nodes, null, nodes.length, node);
  return insertNodeAt(nodes, loc.parentId, loc.index + 1, node);
}

/** ย่อ Block ให้เป็นลูกของ Block ก่อนหน้าในกลุ่มเดียวกัน */
export function indentBlock(nodes: BlockNode[], id: string): BlockNode[] {
  const loc = locateNode(nodes, id);
  if (!loc || loc.index === 0) return nodes;
  const prev = loc.siblings[loc.index - 1];
  const { nodes: without, removed } = removeNode(nodes, id);
  if (!removed) return nodes;
  const prevInTree = findNode(without, prev.id);
  const count = prevInTree ? prevInTree.children.length : 0;
  return insertNodeAt(without, prev.id, count, removed);
}

/** ยก Block ออกไปเป็นพี่น้องต่อจาก Block แม่ */
export function outdentBlock(nodes: BlockNode[], id: string): BlockNode[] {
  const loc = locateNode(nodes, id);
  if (!loc || loc.parentId === null) return nodes;
  const parentLoc = locateNode(nodes, loc.parentId);
  if (!parentLoc) return nodes;
  const { nodes: without, removed } = removeNode(nodes, id);
  if (!removed) return nodes;
  return insertNodeAt(without, parentLoc.parentId, parentLoc.index + 1, removed);
}

/** ย้าย Block (พร้อมลูก) ไปวางก่อน Block เป้าหมาย ในกลุ่มพี่น้องของเป้าหมาย */
export function moveBlockBefore(nodes: BlockNode[], activeId: string, overId: string): BlockNode[] {
  if (activeId === overId) return nodes;
  const activeNode = findNode(nodes, activeId);
  const overLoc = locateNode(nodes, overId);
  if (!activeNode || !overLoc) return nodes;
  // ห้ามวาง Block ไว้ใน Block ลูกของตัวเอง
  if (findNode(activeNode.children, overId)) return nodes;
  const { nodes: without, removed } = removeNode(nodes, activeId);
  if (!removed) return nodes;
  const overAfter = locateNode(without, overId);
  if (!overAfter) return nodes;
  return insertNodeAt(without, overAfter.parentId, overAfter.index, removed);
}
