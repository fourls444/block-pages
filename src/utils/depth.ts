// ระดับรากเป็น 1 รวมบล็อกลูกทั้งหมดแล้วลึกได้ไม่เกิน 3
export const MAX_DEPTH = 3;

export function validDepth(blocks: { id: string; parentId: string | null }[]) {
  const parents = new Map(blocks.map(({ id, parentId }) => [id, parentId]));
  return blocks.every(({ parentId }) => {
    for (let depth = 1; parentId !== null; depth++) {
      if (depth >= MAX_DEPTH || !parents.has(parentId)) return false;
      parentId = parents.get(parentId)!;
    }
    return true;
  });
}
