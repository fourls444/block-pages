import { Files, LogOut, Users } from 'lucide-react';
import { NavLink, useNavigate } from 'react-router-dom';
import { useAuthStore } from '../stores/authStore';
import Brand from './Brand';
import { roleLabel } from '../utils/format';

const linkBase =
  'flex shrink-0 items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors';

export default function Sidebar() {
  const user = useAuthStore((state) => state.user);
  const logout = useAuthStore((state) => state.logout);
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <aside className="sticky top-0 z-20 border-b border-line bg-white md:flex md:h-screen md:w-60 md:shrink-0 md:flex-col md:border-b-0 md:border-r">
      <div className="flex items-center justify-between gap-3 px-4 py-3.5 md:block md:px-5 md:py-8">
        <Brand />
        <button
          type="button"
          onClick={() => void handleLogout()}
          className="icon-btn h-8 w-8 md:hidden"
          aria-label="ออกจากระบบ"
        >
          <LogOut size={16} />
        </button>
      </div>

      <nav className="flex gap-1 overflow-x-auto px-3 pb-3 md:flex-1 md:flex-col md:overflow-visible md:px-3 md:pb-0">
        <p className="hidden px-3 pb-1.5 md:block">
          <span className="section-label">พื้นที่ทำงาน</span>
        </p>
        <NavLink
          to="/pages"
          className={({ isActive }) =>
            `${linkBase} ${
              isActive
                ? 'bg-accent-50 text-accent-700'
                : 'text-ink-600 hover:bg-paper hover:text-ink-900'
            }`
          }
        >
          <Files size={17} /> หน้าเอกสาร
        </NavLink>
        {user?.role === 'super_admin' && (
          <NavLink
            to="/admin/users"
            className={({ isActive }) =>
              `${linkBase} ${
                isActive
                  ? 'bg-accent-50 text-accent-700'
                  : 'text-ink-600 hover:bg-paper hover:text-ink-900'
              }`
            }
          >
            <Users size={17} /> จัดการผู้ใช้
          </NavLink>
        )}
      </nav>

      <div className="hidden border-t border-line p-4 md:block">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent-100 text-sm font-semibold text-accent-700">
            {user?.username.slice(0, 1).toUpperCase()}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-ink-900">{user?.username}</p>
            <p className="text-[11px] text-ink-500">{roleLabel(user?.role)}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void handleLogout()}
          className="btn-secondary btn-sm mt-3 w-full"
        >
          <LogOut size={14} /> ออกจากระบบ
        </button>
      </div>
    </aside>
  );
}
