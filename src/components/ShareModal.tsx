import { useEffect, useState } from 'react';
import { Loader2, Trash2, UserPlus } from 'lucide-react';
import Modal from './Modal';
import { getApiError, pagesApi, usersApi } from '../services/api';
import type { Share, User } from '../types';
import { roleLabel } from '../utils/format';

interface ShareModalProps {
  open: boolean;
  pageId: number | null;
  pageTitle: string;
  ownerId: number;
  onClose: () => void;
}

/** แชร์หน้าเอกสาร: เพิ่ม/เปลี่ยน/ยกเลิกสิทธิ์ Editor และ Viewer */
export default function ShareModal({ open, pageId, pageTitle, ownerId, onClose }: ShareModalProps) {
  const [shares, setShares] = useState<Share[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState('');
  const [role, setRole] = useState<'editor' | 'viewer'>('editor');

  useEffect(() => {
    if (!open || !pageId) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setSelected('');
    Promise.all([pagesApi.get(pageId), usersApi.list()])
      .then(([detail, list]) => {
        if (cancelled) return;
        setShares(detail.shares ?? []);
        setUsers(list);
      })
      .catch((err) => {
        if (!cancelled) setError(getApiError(err).message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, pageId]);

  const changeShare = async (userId: number, newRole: 'editor' | 'viewer' | 'remove') => {
    if (!pageId) return;
    setBusy(true);
    setError(null);
    try {
      const next = await pagesApi.share(pageId, userId, newRole);
      setShares(next);
    } catch (err) {
      setError(getApiError(err).message);
    } finally {
      setBusy(false);
    }
  };

  const addShare = async () => {
    if (!selected) return;
    await changeShare(Number(selected), role);
    setSelected('');
  };

  const candidates = users.filter(
    (user) =>
      user.id !== ownerId &&
      !shares.some((share) => share.userId === user.id) &&
      (!user.status || user.status === 'active'),
  );

  return (
    <Modal open={open} title="แชร์หน้าเอกสาร" onClose={onClose} size="md">
      <p className="mb-4 text-sm text-ink-500">
        หน้า: <span className="font-semibold text-ink-900">{pageTitle}</span>
      </p>

      {error && (
        <div className="mb-4 border-l-2 border-[#a93226] bg-[#fbf1ef] px-3.5 py-2.5 text-sm text-[#8f291f]">
          {error}
        </div>
      )}

      {loading ? (
        <div className="flex justify-center py-8">
          <Loader2 size={20} className="animate-spin text-ink-400" />
        </div>
      ) : (
        <div className="space-y-5">
          <div>
            <p className="label">ผู้ที่มีสิทธิ์เข้าถึง</p>
            {shares.length === 0 ? (
              <p className="rounded-lg border border-line bg-paper px-3.5 py-2.5 text-sm text-ink-500">
                ยังไม่ได้แชร์ มีแค่เจ้าของและ Super Admin
              </p>
            ) : (
              <ul className="divide-y divide-line rounded-lg border border-line">
                {shares.map((share) => (
                  <li
                    key={share.userId}
                    className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-ink-900">{share.username}</p>
                      <p className="truncate text-xs text-ink-500">{share.email}</p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <select
                        value={share.role}
                        disabled={busy}
                        onChange={(event) =>
                          void changeShare(share.userId, event.target.value as 'editor' | 'viewer')
                        }
                        aria-label={`สิทธิ์ของ ${share.username}`}
                        className="input !w-auto !py-1.5 text-xs"
                      >
                        <option value="editor">{roleLabel('editor')} — แก้ไขได้</option>
                        <option value="viewer">{roleLabel('viewer')} — อ่านอย่างเดียว</option>
                      </select>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void changeShare(share.userId, 'remove')}
                        className="rounded-lg p-1.5 text-ink-400 transition-colors hover:bg-[#fbf1ef] hover:text-[#a93226] disabled:opacity-50"
                        title="ยกเลิกการแชร์"
                        aria-label={`ยกเลิกการแชร์ให้ ${share.username}`}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="rounded-lg border border-line bg-paper p-4">
            <p className="label">เพิ่มผู้ใช้</p>
            <div className="flex flex-col gap-2 sm:flex-row">
              <select
                value={selected}
                onChange={(event) => setSelected(event.target.value)}
                aria-label="เลือกผู้ใช้ที่จะแชร์"
                className="input min-w-0 flex-1"
              >
                <option value="">-- เลือกผู้ใช้ --</option>
                {candidates.map((user) => (
                  <option key={user.id} value={user.id}>
                    {user.username} ({user.email})
                  </option>
                ))}
              </select>
              <select
                value={role}
                onChange={(event) => setRole(event.target.value as 'editor' | 'viewer')}
                aria-label="สิทธิ์ที่จะให้"
                className="input sm:w-44"
              >
                <option value="editor">Editor — แก้ไขได้</option>
                <option value="viewer">Viewer — อ่านอย่างเดียว</option>
              </select>
              <button
                type="button"
                onClick={() => void addShare()}
                disabled={!selected || busy}
                className="btn-primary shrink-0"
              >
                {busy ? <Loader2 size={15} className="animate-spin" /> : <UserPlus size={15} />}
                แชร์
              </button>
            </div>
            {candidates.length === 0 && (
              <p className="mt-2 text-xs text-ink-500">
                ไม่มีผู้ใช้ที่เพิ่มได้ (ต้องอนุมัติผู้ใช้ก่อน)
              </p>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}
