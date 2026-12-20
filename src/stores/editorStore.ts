import { validDepth } from '../utils/depth';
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
  moveBlock,
  outdentBlock,
  removeNode,
  updateBlockInTree,
} from '../utils/blockTree';

export type SaveState = 'idle' | 'saving' | 'saved' | 'error';

export interface ConflictInfo {
  block?: Block;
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
  move: (activeId: string, target: string, placement: Parameters<typeof moveBlock>[3]) => boolean;
  addChild: (parentId: string, type: BlockType) => void;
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
  let generation = 0;
  let savedTitle = '';
  let baseline = new Map<string, Block>();
  const remember = (title: string, blocks: Block[]) => {
    savedTitle = title;
    baseline = new Map(blocks.map(block => [block.id, block]));
  };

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

  // ข้อความบล็อกเดียวใช้ version ของบล็อก ส่วนการเปลี่ยนโครงสร้างบันทึกพร้อมกันทั้งหน้า
  const runSave = async () => {
    const state = get();
    if (!state.page || state.conflict || saving || !state.dirty) return;

    saving = true;
    const session = generation;
    const revAtStart = state.revision;
    const pageId = state.page.id;
    const payload = {
      version: state.page.version,
      title: state.page.title,
      blocks: flattenTree(state.nodes),
    };

    set({ saveState: 'saving', saveError: null });

    try {
      const changed = payload.blocks.filter(b => {
        const old = baseline.get(b.id);
        return !old || old.type !== b.type || old.parentId !== b.parentId || old.position !== b.position ||
          (old.content !== b.content && JSON.stringify(old.content) !== JSON.stringify(b.content));
      });
      const single = changed.length === 1 ? changed[0] : undefined;
      const old = single && baseline.get(single.id);
      const res = single && old?.version && old.parentId === single.parentId && old.position === single.position &&
        baseline.size === payload.blocks.length && payload.title === savedTitle
        ? await pagesApi.editBlock(single, old.version)
        : await pagesApi.update(pageId, payload);
      if (session !== generation) return;
      const meta = 'page' in res ? res.page : res;
      const saved = res.blocks ?? payload.blocks;
      const cur = get();
      if (!cur.page || cur.page.id !== pageId) return;
      const stillDirty = cur.revision !== revAtStart;
      const concurrent = meta.version !== payload.version + 1;
      // ไม่รับ version ใหม่แทนบล็อกอื่นถ้าพิมพ์ต่อและมีคนแก้พร้อมกัน
      if (concurrent && stillDirty) {
        set({ conflict: { ...meta, blocks: saved, message: 'เอกสารมีการแก้ไขพร้อมกัน กรุณาตรวจสอบก่อนบันทึก' }, saveState: 'idle' });
        return;
      }
      if (concurrent) resetHistory();
      // บันทึกข้อความทั่วไปแล้วคง reference ของบล็อกอื่นไว้
      const refreshNodes = concurrent || changed.some(b => b.type === 'post' && !b.content.createdAt);
      remember(meta.title, saved);
      set({
        nodes: refreshNodes && !stillDirty ? buildTree(saved) : cur.nodes,
        page: {
          ...cur.page,
          version: meta.version,
          title: stillDirty ? cur.page.title : meta.title,
          updatedAt: meta.updatedAt,
        },
        dirty: stillDirty,
        saveState: stillDirty ? 'saving' : 'saved',
      });
    } catch (error) {
      if (session !== generation) return;
      const cur = get();
      if (!cur.page || cur.page.id !== pageId) return;
      const info = getApiError(error);
      if (info.status === 409 && info.data) {
        // ไม่เขียนทับอัตโนมัติ: เก็บข้อมูลล่าสุดจาก server ไว้ให้ผู้ใช้เลือก
        set({
          conflict: {
            block: cur.revision === revAtStart ? info.data.block as Block | undefined : undefined,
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
      if (session === generation) saving = false;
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
      const session = ++generation;
      saving = false;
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
        if (session !== generation) return;
        remember(data.page.title, data.blocks);
        set({
          page: data.page,
          shares: data.shares ?? [],
          nodes: buildTree(data.blocks),
          loading: false,
        });
      } catch (error) {
        if (session !== generation) return;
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
      generation++;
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
      if (!node || node.type === type || (node.type === 'toggle' && node.children.length)) return;
      const old = node.content;
      const next: BlockContent = { ...defaultContent(type) };
      if (type === 'image') {
        next.url = old.url ?? '';
        next.caption = old.caption ?? '';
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

    move: (activeId, target, placement) => {
      const next = moveBlock(get().nodes, activeId, target, placement);
      if (next === get().nodes) return false;
      recordHistory(get().nodes);
      set({ nodes: next });
      get().markChanged();
      return true;
    },

    addChild: (parentId, type) => {
      const parent = findNode(get().nodes, parentId);
      if (parent?.type !== 'toggle') return;
      const node = createBlock(type);
      const next = insertNodeAt(get().nodes, parentId, parent.children.length, node);
      if (!validDepth(flattenTree(next))) return;
      recordHistory(get().nodes);
      set({ nodes: next, focusBlockId: node.id });
      get().markChanged();
    },

    deleteBlock: (id) => {
      const nodes = get().nodes;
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
      const parent = deleted.parentId && findNode(nodes, deleted.parentId);
      const restored = insertNodeAt(nodes, deleted.parentId, deleted.index, deleted.node);
      const next = (deleted.parentId && (!parent || parent.type !== 'toggle')) || !validDepth(flattenTree(restored))
        ? insertAfter(nodes, null, deleted.node) : restored;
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
        remember(data.page.title, data.blocks);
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

    // หากชนกันเพียงบล็อกเดียว ให้คงบล็อกอื่นจากเซิร์ฟเวอร์ไว้
    resolveConflictOverwrite: async () => {
      const page = get().page;
      if (!page) return;
      clearTimer();
      resetHistory();
      try {
        const latest = get().conflict;
        if (!latest) return;
        // ใช้เฉพาะเวอร์ชันที่ผู้ใช้เห็น ถ้ามีใครแก้อีกจะได้ 409 อีกครั้ง
        const local = latest.block && findNode(get().nodes, latest.block.id);
        const mergeBlock = latest.block && local && (!local.children.length || local.type === 'toggle');
        if (mergeBlock) remember(latest.title, latest.blocks);
        else baseline.clear();
        set({
          nodes: mergeBlock
            ? updateBlockInTree(buildTree(latest.blocks), local.id, { type: local.type, content: local.content })
            : get().nodes,
          page: { ...page, title: mergeBlock ? latest.title : page.title, version: latest.version },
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
      if (get().page?.id !== page.id) return;
      set({ page: { ...get().page!, published: res.page.published, updatedAt: res.page.updatedAt } });
    },

    updateMeta: (patch) => {
      const page = get().page;
      if (!page) return;
      set({ page: { ...page, ...patch } });
    },
  };
});
