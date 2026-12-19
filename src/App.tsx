import { useEffect, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { FileQuestion, Loader2 } from 'lucide-react';
import Sidebar from './components/Sidebar';
import Dashboard from './pages/Dashboard';
import Editor from './pages/Editor';
import Login from './pages/Login';
import PublicPage from './pages/PublicPage';
import Register from './pages/Register';
import Users from './pages/Users';
import { useAuthStore } from './stores/authStore';

function FullScreenLoader() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-paper">
      <Loader2 size={24} className="animate-spin text-ink-400" />
    </div>
  );
}

/** ตรวจ session ก่อนเข้าหน้าที่ต้อง Login ถ้ายังไม่ Login จะพากลับหน้า Login */
function RequireAuth({ children }: { children: ReactNode }) {
  const ready = useAuthStore((state) => state.ready);
  const user = useAuthStore((state) => state.user);
  const location = useLocation();
  if (!ready) return <FullScreenLoader />;
  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  }
  return <>{children}</>;
}

/** หน้าภายในที่มี Sidebar ร่วมกัน */
function AppLayout() {
  return (
    <RequireAuth>
      <div className="min-h-screen bg-paper md:flex">
        <Sidebar />
        <main className="min-w-0 flex-1">
          <Outlet />
        </main>
      </div>
    </RequireAuth>
  );
}

function AdminOnly({ children }: { children: ReactNode }) {
  const user = useAuthStore((state) => state.user);
  if (user?.role !== 'super_admin') return <Navigate to="/pages" replace />;
  return <>{children}</>;
}

function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-paper px-4 text-center">
      <FileQuestion className="mb-3 text-ink-300" size={34} />
      <h1 className="text-xl font-semibold">ไม่พบหน้าที่คุณต้องการ</h1>
      <a href="/pages" className="btn-primary mt-5">
        กลับไปหน้าเอกสาร
      </a>
    </div>
  );
}

export default function App() {
  const bootstrap = useAuthStore((state) => state.bootstrap);

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/p/:slug" element={<PublicPage />} />

        <Route element={<AppLayout />}>
          <Route path="/pages" element={<Dashboard />} />
          <Route
            path="/admin/users"
            element={
              <AdminOnly>
                <Users />
              </AdminOnly>
            }
          />
        </Route>

        <Route
          path="/pages/:id"
          element={
            <RequireAuth>
              <Editor />
            </RequireAuth>
          }
        />

        <Route path="/" element={<Navigate to="/pages" replace />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </BrowserRouter>
  );
}
