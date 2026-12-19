export interface RegisterForm {
  username: string;
  email: string;
  password: string;
}

/** ตรวจสอบข้อมูลสมัครสมาชิกก่อนส่ง (ฝั่ง server ตรวจซ้ำอีกครั้ง) */
export function validateRegister(form: RegisterForm): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!/^[A-Za-z0-9_.-]{4,20}$/.test(form.username.trim())) {
    errors.username = 'ชื่อผู้ใช้: 4–20 ตัว a-z A-Z 0-9 . _ -';
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
    errors.email = 'รูปแบบอีเมลไม่ถูกต้อง';
  }
  if (form.password.length < 8) {
    errors.password = 'รหัสผ่านอย่างน้อย 8 ตัวอักษร';
  }
  return errors;
}

export function validateLogin(identifier: string, password: string): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!identifier.trim()) errors.identifier = 'กรุณากรอกชื่อผู้ใช้หรืออีเมล';
  if (!password) errors.password = 'กรุณากรอกรหัสผ่าน';
  return errors;
}

export function validatePageTitle(title: string): string | null {
  const value = title.trim();
  if (!value) return 'กรุณากรอกชื่อหน้า';
  if (value.length > 120) return 'ชื่อหน้ายาวไม่เกิน 120 ตัวอักษร';
  return null;
}
