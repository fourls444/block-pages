import { create } from 'zustand';
import { api, authApi } from '../services/api';
import type { User } from '../types';

interface AuthState {
  user: User | null;
  ready: boolean;
  bootstrap: () => Promise<void>;
  login: (identifier: string, password: string) => Promise<void>;
  register: (payload: { username: string; email: string; password: string }) => Promise<string>;
  logout: () => Promise<void>;
  setUser: (user: User | null) => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  ready: false,

  // ตรวจ session เดิมจาก cookie เมื่อเปิดเว็บครั้งแรก
  bootstrap: async () => {
    try {
      const user = await authApi.me();
      set({ user, ready: true });
    } catch {
      set({ user: null, ready: true });
    }
  },

  login: async (identifier, password) => {
    const user = await authApi.login(identifier, password);
    set({ user });
  },

  register: async (payload) => authApi.register(payload),

  logout: async () => {
    try {
      await authApi.logout();
    } finally {
      set({ user: null });
    }
  },

  setUser: (user) => set({ user }),
}));

// เมื่อ session หมดอายุ (API ตอบ 401) ให้ล้างผู้ใช้ ระบบจะพากลับหน้า Login อัตโนมัติ
api.interceptors.response.use(
  (response) => response,
  (error) => {
    const url = String(error?.config?.url ?? '');
    const isAuthCall = url.startsWith('/auth/');
    if (error?.response?.status === 401 && !isAuthCall) {
      useAuthStore.getState().setUser(null);
    }
    return Promise.reject(error);
  },
);
