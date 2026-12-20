import axios, { type AxiosError } from 'axios';
import type {
  Block,
  PageDetail,
  PageListResponse,
  PageMeta,
  PublicPageData,
  Share,
  User,
} from '../types';

export const api = axios.create({
  baseURL: '/api',
  withCredentials: true,
  timeout: 15000,
});

export interface ApiErrorInfo {
  status: number;
  message: string;
  fieldErrors: Record<string, string>;
  data: Record<string, unknown> | null;
}

/** รวมข้อความผิดพลาดจาก axios ให้เป็นรูปแบบเดียว */
export function getApiError(error: unknown): ApiErrorInfo {
  if (axios.isAxiosError(error)) {
    const err = error as AxiosError<{
      error?: string;
      fieldErrors?: Record<string, string>;
      [key: string]: unknown;
    }>;
    const data = err.response?.data ?? null;
    let message = data?.error;
    if (!message) {
      if (err.code === 'ECONNABORTED') message = 'การเชื่อมต่อใช้เวลานานเกินไป';
      else if (err.response) message = `เซิร์ฟเวอร์ตอบกลับผิดพลาด (${err.response.status})`;
      else message = 'ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้';
    }
    return {
      status: err.response?.status ?? 0,
      message,
      fieldErrors: data?.fieldErrors ?? {},
      data,
    };
  }
  return { status: 0, message: 'เกิดข้อผิดพลาดที่ไม่คาดคิด', fieldErrors: {}, data: null };
}

export const authApi = {
  me: async (): Promise<User> => (await api.get<{ user: User }>('/auth/me')).data.user,
  login: async (identifier: string, password: string): Promise<User> =>
    (await api.post<{ user: User }>('/auth/login', { identifier, password })).data.user,
  register: async (payload: { username: string; email: string; password: string }): Promise<string> =>
    (await api.post<{ message: string }>('/auth/register', payload)).data.message,
  logout: async (): Promise<void> => {
    await api.post('/auth/logout');
  },
};

export const pagesApi = {
  editBlock: async (block: Block, version: number) =>
    (await api.patch<{ blocks: Block[]; version: number; title: string; updatedAt: string }>(
      `/blocks/${encodeURIComponent(block.id)}`, { type: block.type, content: block.content, version },
    )).data,
  list: async (params: { search?: string; limit?: number; skip?: number }): Promise<PageListResponse> =>
    (await api.get<PageListResponse>('/pages', { params })).data,
  create: async (title: string): Promise<PageMeta> =>
    (await api.post<{ page: PageMeta }>('/pages', { title })).data.page,
  get: async (id: number): Promise<PageDetail> => (await api.get<PageDetail>(`/pages/${id}`)).data,
  update: async (
    id: number,
    payload: { version?: number; title?: string; blocks?: Block[]; published?: boolean; slug?: string },
  ): Promise<{ page: PageMeta; blocks?: Block[]; shares?: Share[] }> =>
    (await api.patch(`/pages/${id}`, payload)).data,
  remove: async (id: number): Promise<void> => {
    await api.delete(`/pages/${id}`);
  },
  share: async (id: number, userId: number, role: 'editor' | 'viewer' | 'remove'): Promise<Share[]> =>
    (await api.post<{ shares: Share[] }>(`/pages/${id}/share`, { userId, role })).data.shares,
};

export const usersApi = {
  list: async (): Promise<User[]> => (await api.get<{ users: User[] }>('/users')).data.users,
  update: async (id: number, payload: { status?: string; role?: string }): Promise<User> =>
    (await api.patch<{ user: User }>(`/users/${id}`, payload)).data.user,
  remove: async (id: number): Promise<void> => {
    await api.delete(`/users/${id}`);
  },
};

export const publicApi = {
  get: async (slug: string): Promise<PublicPageData> =>
    (await api.get<PublicPageData>(`/public/${encodeURIComponent(slug)}`)).data,
};

export const uploadsApi = {
  upload: async (dataUrl: string, onProgress: (percent: number) => void): Promise<string> =>
    (await api.post<{ url: string }>('/uploads', { dataUrl }, {
      onUploadProgress: ({ loaded, total }) => {
        if (total) onProgress(Math.round((loaded / total) * 100));
      },
    })).data.url,
};
