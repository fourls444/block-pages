import { useState, type FormEvent } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { CheckCircle2, Loader2, UserPlus } from 'lucide-react';
import AuthShell from '../components/AuthShell';
import { getApiError } from '../services/api';
import { useAuthStore } from '../stores/authStore';
import { validateRegister } from '../utils/validation';

export default function Register() {
  const user = useAuthStore((state) => state.user);
  const ready = useAuthStore((state) => state.ready);
  const register = useAuthStore((state) => state.register);

  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState<string | null>(null);

  if (ready && user) return <Navigate to="/pages" replace />;

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const errors = validateRegister({ username, email, password });
    setFieldErrors(errors);
    setError(null);
    if (Object.keys(errors).length > 0) return;

    setSubmitting(true);
    try {
      const message = await register({ username: username.trim(), email: email.trim(), password });
      setSuccess(message);
    } catch (err) {
      const info = getApiError(err);
      setError(info.message);
      setFieldErrors(info.fieldErrors);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell title="สมัครสมาชิก" subtitle="สร้างบัญชี แล้วรอผู้ดูแลอนุมัติ">
      {success ? (
        <div className="card p-7 text-center">
          <span className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-lg bg-accent-50 text-accent-600 ring-1 ring-inset ring-accent-200">
            <CheckCircle2 size={24} />
          </span>
          <h2 className="text-base font-semibold">สมัครสำเร็จ</h2>
          <p className="mt-2 text-sm leading-6 text-ink-600">{success}</p>
          <Link to="/login" className="btn-primary mt-6 w-full">
            ไปเข้าสู่ระบบ
          </Link>
        </div>
      ) : (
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
              <label htmlFor="username" className="label">
                ชื่อผู้ใช้
              </label>
              <input
                id="username"
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                className="input"
                placeholder="4–20 ตัว a-z 0-9 . _ -"
                autoComplete="username"
                autoFocus
                aria-invalid={!!fieldErrors.username}
              />
              {fieldErrors.username ? (
                <p className="field-error">{fieldErrors.username}</p>
              ) : (
                <p className="mt-1.5 text-xs text-ink-400">4–20 ตัวอักษร: a-z A-Z 0-9 . _ -</p>
              )}
            </div>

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
                autoComplete="email"
                aria-invalid={!!fieldErrors.email}
              />
              {fieldErrors.email && <p className="field-error">{fieldErrors.email}</p>}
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
                placeholder="อย่างน้อย 8 ตัวอักษร"
                autoComplete="new-password"
                aria-invalid={!!fieldErrors.password}
              />
              {fieldErrors.password ? (
                <p className="field-error">{fieldErrors.password}</p>
              ) : (
                <p className="mt-1.5 text-xs text-ink-400">อย่างน้อย 8 ตัวอักษร</p>
              )}
            </div>
          </div>

          <button type="submit" disabled={submitting} className="btn-primary mt-6 w-full">
            {submitting ? <Loader2 size={16} className="animate-spin" /> : <UserPlus size={16} />}
            {submitting ? 'กำลังสมัคร...' : 'สมัครสมาชิก'}
          </button>

          <p className="mt-5 border-t border-line pt-4 text-center text-sm text-ink-500">
            มีบัญชีอยู่แล้ว?{' '}
            <Link to="/login" className="font-medium text-accent-700 underline underline-offset-2 hover:text-accent-600">
              เข้าสู่ระบบ
            </Link>
          </p>
        </form>
      )}
    </AuthShell>
  );
}
