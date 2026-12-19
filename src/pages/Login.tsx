import { useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Loader2, LogIn } from 'lucide-react';
import AuthShell from '../components/AuthShell';
import { getApiError } from '../services/api';
import { useAuthStore } from '../stores/authStore';
import { validateLogin } from '../utils/validation';

export default function Login() {
  const user = useAuthStore((state) => state.user);
  const ready = useAuthStore((state) => state.ready);
  const login = useAuthStore((state) => state.login);
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from || '/pages';

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (ready && user) return <Navigate to={from} replace />;

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const errors = validateLogin(identifier, password);
    setFieldErrors(errors);
    setError(null);
    if (Object.keys(errors).length > 0) return;

    setSubmitting(true);
    try {
      await login(identifier, password);
      navigate(from, { replace: true });
    } catch (err) {
      const info = getApiError(err);
      setError(info.message);
      setFieldErrors(info.fieldErrors);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell title="เข้าสู่ระบบ" subtitle="จัดการเอกสารของคุณต่อจากเดิม">
      <form onSubmit={(event) => void onSubmit(event)} className="card p-6" noValidate>
        {error && (
          <div
            role="alert"
            className="mb-5 border-l-2 border-[#a93226] bg-[#fbf1ef] px-3 py-2.5 text-sm text-[#8f291f]"
          >
            {error}
          </div>
        )}

        <div className="space-y-4">
          <div>
            <label htmlFor="identifier" className="label">
              ชื่อผู้ใช้หรืออีเมล
            </label>
            <input
              id="identifier"
              value={identifier}
              onChange={(event) => setIdentifier(event.target.value)}
              className="input"
              placeholder="admin หรือ admin@metro.test"
              autoComplete="username"
              autoFocus
              aria-invalid={!!fieldErrors.identifier}
            />
            {fieldErrors.identifier && <p className="field-error">{fieldErrors.identifier}</p>}
          </div>

          <div>
            <label htmlFor="password" className="label">
              รหัสผ่าน
            </label>
            <input
              id="password"
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="input"
              placeholder="รหัสผ่าน"
              autoComplete="current-password"
              aria-invalid={!!fieldErrors.password}
            />
            {fieldErrors.password && <p className="field-error">{fieldErrors.password}</p>}
          </div>
        </div>

        <button type="submit" disabled={submitting} className="btn-primary mt-6 w-full">
          {submitting ? <Loader2 size={16} className="animate-spin" /> : <LogIn size={16} />}
          {submitting ? 'กำลังเข้าสู่ระบบ...' : 'เข้าสู่ระบบ'}
        </button>

        <p className="mt-5 border-t border-line pt-4 text-center text-sm text-ink-500">
          ยังไม่มีบัญชี?{' '}
          <Link to="/register" className="font-medium text-accent-700 underline underline-offset-2 hover:text-accent-600">
            สมัครสมาชิก
          </Link>
        </p>
      </form>

      <p className="mt-5 text-center font-mono text-[11px] text-ink-400">
        บัญชีทดสอบ: admin / admin1234 · user / user1234
      </p>
    </AuthShell>
  );
}
