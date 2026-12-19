import { create } from 'zustand';
import { getApiError, pagesApi } from '../services/api';
import type { Block, BlockContent, BlockNode, BlockType, PageMeta, Share } from '../types';
import {
  buildTree,
  createBlock,
  defaultContent,
  findNode,
  flattenTree,
  indentBlock,
  insertAfter,
  insertNodeAt,
  locateNode,
  moveBlockBefore,
  outdentBlock,
  removeNode,
  updateBlockInTree,
} from '../utils/blockTree';

export type SaveState = 'idle' | 'saving' | 'saved' | 'error';

export interface ConflictInfo {
  message: string;
  version: number;
  title: string;
  blocks: Block[];
  updatedAt: string;
}

export interface DeletedBlock {
  node: BlockNode;
  parentId: string | null;
  index: number;
}

const SAVE_DEBOUNCE_MS = 600; // บันทึกอัตโนมัติหลังหยุดพิมพ์ 600 มิลลิวินาที
const HISTORY_LIMIT = 50; // เก็บประวัติสำหรับ Undo/Redo ไว้ 50 ขั้น
const COALESCE_MS = 800; // พิมพ์ต่อเนื่องใน Block เดียวกันนับเป็นขั้นเดียว

interface EditorState {
  page: PageMeta | null;
  shares: Share[];
  nodes: BlockNode[];
  loading: boolean;
  loadError: string | null;
  saveState: SaveState;
  saveError: string | null;
  conflict: ConflictInfo | null;
  dirty: boolean;
  revision: number;
  deleted: DeletedBlock | null;
  focusBlockId: string | null;

  load: (pageId: number) => Promise<void>;
  reset: () => void;
  flush: () => void;
  markChanged: () => void;
  setTitle: (title: string) => void;
  addBlock: (afterId: string | null, type?: BlockType) => string;
  setBlockContent: (id: string, content: BlockContent) => void;
  setBlockType: (id: string, type: BlockType) => void;
  indent: (id: string) => void;
  outdent: (id: string) => void;
  moveBefore: (activeId: string, overId: string) => void;
  deleteBlock: (id: string) => void;
  undoDelete: () => void;
  undo: () => void;
  redo: () => void;
  dismissDeleted: () => void;
  focusBlock: (id: string) => void;
  clearFocus: () => void;
  saveNow: () => Promise<void>;
  resolveConflictReload: () => Promise<void>;
  resolveConflictOverwrite: () => Promise<void>;
  setPublished: (published: boolean) => Promise<void>;
  updateMeta: (patch: Partial<PageMeta>) => void;
}

export const useEditorStore = create<EditorState>((set, get) => {
  let saveTimer: ReturnType<typeof setTimeout> | null = null;
  let saving = false;

  // ประวัติการแก้ไข Block สำหรับ Undo/Redo ด้วยคีย์บอร์ด
  let past: BlockNode[][] = [];
  let future: BlockNode[][] = [];
  let lastKey: string | null = null;
  let lastAt = 0;

  const resetHistory = () => {
    past = [];
    future = [];
    lastKey = null;
    lastAt = 0;
  };

  /** เก็บ snapshot ก่อนแก้ไข; ถ้า key เดิมภายใน COALESCE_MS จะรวมเป็นการกระทำเดียว */
  const recordHistory = (nodes: BlockNode[], key: string | null = null) => {
    const now = Date.now();
    if (key && lastKey === key && now - lastAt < COALESCE_MS) {
      lastAt = now;
      return;
    }
    past.push(nodes);
    if (past.length > HISTORY_LIMIT) past.shift();
    future = [];
    lastKey = key;
    lastAt = now;
  };

  const clearTimer = () => {
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
  };

  const scheduleSave = () => {
    clearTimer();
    saveTimer = setTimeout(() => {
      saveTimer = null;
      void runSave();
    }, SAVE_DEBOUNCE_MS);
  };

  /** ส่งข้อมูลทั้งหน้าไปบันทึกพร้อม version ปัจจุบัน ถ้า version ไม่ตรง server จะตอบ 409 */
  const runSave = async () => {
    const state = get();
    if (!state.page || state.conflict || saving || !state.dirty) return;

    saving = true;
    const revAtStart = state.revision;
    const pageId = state.page.id;
    const payload = {
      version: state.page.version,
      title: state.page.title,
      blocks: flattenTree(state.nodes),
    };

    set({ saveState: 'saving', saveError: null });

    try {
      const res = await pagesApi.update(pageId, payload);
      const cur = get();
      if (!cur.page || cur.page.id !== pageId) return;
      const stillDirty = cur.revision !== revAtStart;
      set({
        page: {
          ...cur.page,
          version: res.page.version,
          title: res.page.title,
          updatedAt: res.page.updatedAt,
        },
        dirty: stillDirty,
        saveState: stillDirty ? 'saving' : 'saved',
      });
    } catch (error) {
      const cur = get();
      if (!cur.page || cur.page.id !== pageId) return;
      const info = getApiError(error);
      if (info.status === 409 && info.data) {
        // ไม่เขียนทับอัตโนมัติ: เก็บข้อมูลล่าสุดจาก server ไว้ให้ผู้ใช้เลือก
        set({
          conflict: {
            message: info.message,
            version: Number(info.data.version),
            title: String(info.data.title ?? ''),
            blocks: Array.isArray(info.data.blocks) ? (info.data.blocks as Block[]) : [],
            updatedAt: String(info.data.updatedAt ?? ''),
          },
          saveState: 'idle',
        });
      } else {
        set({ saveState: 'error', saveError: info.message });
      }
    } finally {
      saving = false;
    }

    // มีการแก้ไขใหม่ระหว่างส่งข้อมูล ให้บันทึกรอบถัดไป
    const after = get();
    if (
      after.page?.id === pageId &&
      after.dirty &&
      !after.conflict &&
      after.saveState === 'saving' &&
      !saving
    ) {
      scheduleSave();
    }
  };

  return {
    page: null,
    shares: [],
    nodes: [],
    loading: false,
    loadError: null,
    saveState: 'idle',
    saveError: null,
    conflict: null,
    dirty: false,
    revision: 0,
    deleted: null,
    focusBlockId: null,

    load: async (pageId) => {
      clearTimer();
      resetHistory();
      set({
        page: null,
        shares: [],
        nodes: [],
        loading: true,
        loadError: null,
        saveState: 'idle',
        saveError: null,
        conflict: null,
        dirty: false,
        revision: 0,
        deleted: null,
        focusBlockId: null,
      });
      try {
        const data = await pagesApi.get(pageId);
        set({
          page: data.page,
          shares: data.shares ?? [],
          nodes: buildTree(data.blocks),
          loading: false,
        });
      } catch (error) {
        const info = getApiError(error);
        set({
          loading: false,
          loadError:
            info.status === 403 || info.status === 404
              ? info.message
              : 'โหลดหน้าเอกสารไม่สำเร็จ กรุณาลองใหม่อีกครั้ง',
        });
      }
    },

    reset: () => {
      clearTimer();
      resetHistory();
      set({
        page: null,
        shares: [],
        nodes: [],
        loading: false,
        loadError: null,
        saveState: 'idle',
        saveError: null,
        conflict: null,
        dirty: false,
        revision: 0,
        deleted: null,
        focusBlockId: null,
      });
    },

    // เรียกตอนออกจากหน้า: ถ้ามีการแก้ไขค้างอยู่ให้บันทึกทันที
    flush: () => {
      if (!saveTimer) return;
      clearTimer();
      const state = get();
      if (state.dirty && !state.conflict && state.page) {
        if (saving) scheduleSave();
        else void runSave();
      }
    },

    markChanged: () => {
      set((state) => ({
        revision: state.revision + 1,
        dirty: true,
        saveState: state.conflict ? state.saveState : 'saving',
      }));
      if (!get().conflict) scheduleSave();
    },

    setTitle: (title) => {
      const page = get().page;
      if (!page) return;
      set({ page: { ...page, title } });
      get().markChanged();
    },

    addBlock: (afterId, type = 'paragraph') => {
      const node = createBlock(type);
      recordHistory(get().nodes);
      const nodes = insertAfter(get().nodes, afterId, node);
      set({ nodes, focusBlockId: node.id });
      get().markChanged();
      return node.id;
    },

    setBlockContent: (id, content) => {
      recordHistory(get().nodes, `content:${id}`);
      set({ nodes: updateBlockInTree(get().nodes, id, { content }) });
      get().markChanged();
    },

    setBlockType: (id, type) => {
      const nodes = get().nodes;
      const node = findNode(nodes, id);
      if (!node || node.type === type) return;
      const old = node.content;
      const next: BlockContent = { ...defaultContent(type) };
      if (type === 'image') {
        next.url = old.url ?? '';
        next.caption = old.caption ?? '';
      } else if (type === 'code') {
        next.text = old.text ?? '';
        next.language = old.language ?? '';
      } else if (type === 'checklist') {
        next.text = old.text ?? '';
        next.checked = old.checked ?? false;
      } else {
        next.text = old.text ?? '';
      }
      set({ nodes: updateBlockInTree(nodes, id, { type, content: next }) });
      recordHistory(nodes);
      get().markChanged();
    },

    indent: (id) => {
      const next = indentBlock(get().nodes, id);
      if (next === get().nodes) return;
      recordHistory(get().nodes);
      set({ nodes: next });
      get().markChanged();
    },

    outdent: (id) => {
      const next = outdentBlock(get().nodes, id);
      if (next === get().nodes) return;
      recordHistory(get().nodes);
      set({ nodes: next });
      get().markChanged();
    },

    moveBefore: (activeId, overId) => {
      const next = moveBlockBefore(get().nodes, activeId, overId);
      if (next === get().nodes) return;
      recordHistory(get().nodes);
      set({ nodes: next });
      get().markChanged();
    },

    deleteBlock: (id) => {
      const nodes = get().nodes;
      // ห้ามลบ Block สุดท้ายของหน้า
      if (flattenTree(nodes).length <= 1) return;
      const loc = locateNode(nodes, id);
      if (!loc) return;
      const { nodes: next, removed } = removeNode(nodes, id);
      if (!removed) return;
      recordHistory(nodes);
      set({ nodes: next, deleted: { node: removed, parentId: loc.parentId, index: loc.index } });
      get().markChanged();
    },

    undoDelete: () => {
      const { nodes, deleted } = get();
      if (!deleted) return;
      recordHistory(nodes);
      const next = insertNodeAt(nodes, deleted.parentId, deleted.index, deleted.node);
      set({ nodes: next, deleted: null });
      get().markChanged();
    },

    undo: () => {
      const current = get().nodes;
      const prev = past.pop();
      if (!prev) return;
      future.push(current);
      lastKey = null;
      lastAt = 0;
      set({ nodes: prev, deleted: null });
      get().markChanged();
    },

    redo: () => {
      const current = get().nodes;
      const next = future.pop();
      if (!next) return;
      past.push(current);
      if (past.length > HISTORY_LIMIT) past.shift();
      lastKey = null;
      lastAt = 0;
      set({ nodes: next, deleted: null });
      get().markChanged();
    },

    dismissDeleted: () => set({ deleted: null }),

    focusBlock: (id) => set({ focusBlockId: id }),

    clearFocus: () => set({ focusBlockId: null }),

    saveNow: async () => {
      clearTimer();
      await runSave();
    },

    // เลือกใช้ข้อมูลล่าสุดจาก server (ทิ้งการแก้ไขของเราที่ยังไม่ถูกบันทึก)
    resolveConflictReload: async () => {
      const page = get().page;
      if (!page) return;
      clearTimer();
      resetHistory();
      try {
        const data = await pagesApi.get(page.id);
        set({
          page: data.page,
          shares: data.shares ?? get().shares,
          nodes: buildTree(data.blocks),
          conflict: null,
          dirty: false,
          saveState: 'saved',
          saveError: null,
          revision: get().revision + 1,
        });
      } catch {
        set({ conflict: null, saveState: 'error', saveError: 'โหลดข้อมูลล่าสุดไม่สำเร็จ กรุณาลองใหม่' });
      }
    },

    // ผู้ใช้ยืนยันให้บันทึกของเราทับเวอร์ชันล่าสุด (ต้องดึง version ล่าสุดก่อน)
    resolveConflictOverwrite: async () => {
      const page = get().page;
      if (!page) return;
      clearTimer();
      resetHistory();
      try {
        const latest = await pagesApi.get(page.id);
        set({
          page: { ...page, version: latest.page.version },
          conflict: null,
          dirty: true,
          saveState: 'idle',
          revision: get().revision + 1,
        });
        await runSave();
      } catch {
        set({ conflict: null, saveState: 'error', saveError: 'บันทึกทับไม่สำเร็จ กรุณาลองใหม่' });
      }
    },

    setPublished: async (published) => {
      const page = get().page;
      if (!page) return;
      const res = await pagesApi.update(page.id, { published });
      set({ page: { ...page, published: res.page.published, updatedAt: res.page.updatedAt } });
    },

    updateMeta: (patch) => {
      const page = get().page;
      if (!page) return;
      set({ page: { ...page, ...patch } });
    },
  };
});
