import { useEffect, useState } from 'react';
import { CheckCircle2, Loader2, ShieldCheck, Trash2, UserX } from 'lucide-react';
import Modal from '../components/Modal';
import { getApiError, usersApi } from '../services/api';
import { useAuthStore } from '../stores/authStore';
import type { User, UserRole, UserStatus } from '../types';
import { formatDateTime, roleLabel, statusLabel } from '../utils/format';

function statusBadgeClass(status: string | undefined): string {
  switch (status) {
    case 'active':
      return 'badge bg-accent-50 text-accent-700';
    case 'pending':
      return 'badge bg-[#f6efe2] text-[#7a5a23]';
    default:
      return 'badge bg-paper-deep text-ink-500';
  }
}

/** หน้าจัดการผู้ใช้สำหรับ Super Admin: อนุมัติ ระงับ เปลี่ยนสิทธิ์ และลบ */
export default function Users() {
  const currentUser = useAuthStore((state) => state.user);
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<User | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadUsers = async () => {
    setLoading(true);
    setError(null);
    try {
      setUsers(await usersApi.list());
    } catch (err) {
      setError(getApiError(err).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadUsers();
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 3500);
    return () => clearTimeout(timer);
  }, [notice]);

  const updateUser = async (user: User, payload: { status?: UserStatus; role?: UserRole }) => {
    setBusyId(user.id);
    setError(null);
    try {
      const updated = await usersApi.update(user.id, payload);
      setUsers((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      setNotice(`อัปเดต ${updated.username} แล้ว`);
    } catch (err) {
      setError(getApiError(err).message);
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setError(null);
    try {
      await usersApi.remove(deleteTarget.id);
      setUsers((prev) => prev.filter((item) => item.id !== deleteTarget.id));
      setNotice(`ลบผู้ใช้ ${deleteTarget.username} แล้ว`);
      setDeleteTarget(null);
    } catch (err) {
      setError(getApiError(err).message);
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  const pendingCount = users.filter((user) => user.status === 'pending').length;

  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-7 sm:px-8 sm:py-10">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4 border-b border-line pb-5">
        <div>
          <p className="section-label">ผู้ดูแลระบบ</p>
          <h1 className="mt-1.5 text-2xl font-semibold">จัดการผู้ใช้</h1>
          <p className="mt-1 text-sm text-ink-500">
            อนุมัติ ระงับ เปลี่ยนสิทธิ์ หรือลบผู้ใช้
          </p>
        </div>
        <div className="flex items-center gap-3 text-xs text-ink-500">
          <span>ผู้ใช้ทั้งหมด {users.length}</span>
          {pendingCount > 0 && (
            <span className="badge bg-[#f6efe2] px-2 py-1 text-[#7a5a23]">รออนุมัติ {pendingCount}</span>
          )}
        </div>
      </div>

      {notice && (
        <div className="mb-4 border-l-2 border-accent-500 bg-accent-50 px-4 py-2.5 text-sm text-accent-800">
          {notice}
        </div>
      )}
      {error && (
        <div role="alert" className="mb-4 border-l-2 border-[#a93226] bg-[#fbf1ef] px-4 py-2.5 text-sm text-[#8f291f]">
          {error}
        </div>
      )}

      {loading ? (
        <div className="flex justify-center py-16">
          <Loader2 size={22} className="animate-spin text-ink-400" />
        </div>
      ) : (
        <div className="card overflow-hidden">
          <ul className="divide-y divide-line">
            {users.map((user) => {
              const isSelf = user.id === currentUser?.id;
              const busy = busyId === user.id;
              return (
                <li
                  key={user.id}
                  className="flex flex-col gap-3 px-4 py-3.5 transition-colors hover:bg-paper/70 lg:flex-row lg:items-center lg:justify-between"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-paper-deep text-xs font-semibold text-ink-700">
                      {user.username.slice(0, 1).toUpperCase()}
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[15px] font-medium text-ink-900">{user.username}</span>
                        {isSelf && <span className="badge bg-accent-50 text-accent-700">คุณ</span>}
                        <span className={statusBadgeClass(user.status)}>{statusLabel(user.status)}</span>
                        <span className="badge bg-paper-deep text-ink-600">
                          {user.role === 'super_admin' && <ShieldCheck size={11} />}
                          {roleLabel(user.role)}
                        </span>
                      </div>
                      <p className="mt-1 truncate text-xs text-ink-500">
                        {user.email}
                        {user.createdAt ? ` · สมัครเมื่อ ${formatDateTime(user.createdAt)}` : ''}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {user.status === 'pending' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void updateUser(user, { status: 'active' })}
                        className="btn-primary !px-2.5 !py-1.5 text-xs"
                      >
                        {busy ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}
                        อนุมัติ
                      </button>
                    )}
                    {user.status === 'active' && !isSelf && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void updateUser(user, { status: 'disabled' })}
                        className="btn-secondary !px-2.5 !py-1.5 text-xs"
                      >
                        {busy ? <Loader2 size={14} className="animate-spin" /> : <UserX size={14} />}
                        ระงับ
                      </button>
                    )}
                    {user.status === 'disabled' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void updateUser(user, { status: 'active' })}
                        className="btn-secondary !px-2.5 !py-1.5 text-xs"
                      >
                        {busy ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}
                        เปิดใช้อีกครั้ง
                      </button>
                    )}

                    <select
                      value={user.role}
                      disabled={busy || isSelf}
                      aria-label={`สิทธิ์ของ ${user.username}`}
                      onChange={(event) =>
                        void updateUser(user, { role: event.target.value as UserRole })
                      }
                      className="input !w-auto !py-1.5 text-xs"
                    >
                      <option value="general_user">General User</option>
                      <option value="super_admin">Super Admin</option>
                    </select>

                    {!isSelf && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setDeleteTarget(user)}
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-ink-400 transition-colors hover:bg-[#fbf1ef] hover:text-[#a93226]"
                        title="ลบผู้ใช้"
                        aria-label={`ลบผู้ใช้ ${user.username}`}
                      >
                        <Trash2 size={15} />
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <Modal
        open={!!deleteTarget}
        title="ลบผู้ใช้"
        onClose={() => setDeleteTarget(null)}
        size="sm"
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={() => setDeleteTarget(null)}>
              ยกเลิก
            </button>
            <button type="button" className="btn-danger" disabled={deleting} onClick={() => void handleDelete()}>
              {deleting && <Loader2 size={15} className="animate-spin" />}
              ลบผู้ใช้
            </button>
          </>
        }
      >
        <p className="text-sm leading-6 text-ink-600">
          ต้องการลบผู้ใช้ <span className="font-semibold text-ink-900">{deleteTarget?.username}</span>{' '}
          ใช่ไหม? ถ้ามีหน้าเอกสาร ต้องลบหน้าก่อน
        </p>
      </Modal>
    </div>
  );
}
