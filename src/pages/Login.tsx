import PasswordInput from '../components/PasswordInput';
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

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (ready && user) return <Navigate to={from} replace />;

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const errors = validateLogin(email, password);
    setFieldErrors(errors);
    setError(null);
    if (Object.keys(errors).length > 0) return;

    setSubmitting(true);
    try {
      await login(email, password);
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
    <AuthShell title="เข้าสู่ระบบ" subtitle="เข้าสู่พื้นที่ทำงานของคุณ">
      <form onSubmit={(event) => void onSubmit(event)} noValidate>
        {error && (
          <div role="alert" className="alert alert-error mb-5">
            {error}
          </div>
        )}

        <div className="space-y-5">
          <div>
            <label htmlFor="email" className="label">
              อีเมล
            </label>
            <input
              id="email"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="input"
              placeholder="name@example.com"
              autoComplete="username"
              autoFocus
              aria-invalid={!!fieldErrors.email}
            />
            {fieldErrors.email && <p className="field-error">{fieldErrors.email}</p>}
          </div>

          <div>
            <label htmlFor="password" className="label">
              รหัสผ่าน
            </label>
            <PasswordInput
              id="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="กรอกรหัสผ่าน"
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
    </AuthShell>
  );
}
