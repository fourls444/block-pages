export type UserRole = 'super_admin' | 'general_user';
export type UserStatus = 'pending' | 'active' | 'disabled';

export interface User {
  id: number;
  username: string;
  email: string;
  role?: UserRole;
  status?: UserStatus;
  createdAt?: string;
}

export type PageRole = 'owner' | 'editor' | 'viewer';

export type BlockType =
  | 'post'
  | 'toggle'
  | 'paragraph'
  | 'heading1'
  | 'heading2'
  | 'heading3'
  | 'checklist'
  | 'image';

export interface BlockContent {
  author?: string;
  createdAt?: string;
  text?: string;
  checked?: boolean;
  url?: string;
  caption?: string;
}

export interface Block {
  version?: number;
  id: string;
  parentId: string | null;
  type: BlockType;
  content: BlockContent;
  position: number;
}

export interface BlockNode extends Block {
  children: BlockNode[];
}

export interface PageMeta {
  id: number;
  title: string;
  slug: string;
  ownerId: number;
  ownerName: string;
  published: boolean;
  version: number;
  createdAt: string;
  updatedAt: string;
  role?: PageRole;
}

export interface Share {
  userId: number;
  username: string;
  email: string;
  role: 'editor' | 'viewer';
}

export interface PageDetail {
  page: PageMeta;
  blocks: Block[];
  shares: Share[];
}

export interface PageListResponse {
  items: PageMeta[];
  total: number;
  skip: number;
  limit: number;
}

export interface PublicPageData {
  page: { title: string; slug: string; updatedAt: string };
  blocks: Block[];
}
