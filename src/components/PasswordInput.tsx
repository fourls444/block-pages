import { useState, type ComponentProps } from 'react';
import { Eye, EyeOff } from 'lucide-react';

export default function PasswordInput(props: ComponentProps<'input'>) {
  const [visible, setVisible] = useState(false);
  const Icon = visible ? EyeOff : Eye;
  return (
    <div className="relative">
      <input {...props} type={visible ? 'text' : 'password'} className="input pr-12" />
      <button
        type="button"
        className="icon-btn absolute right-1 top-1/2 size-10 -translate-y-1/2"
        aria-label={visible ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน'}
        onClick={() => setVisible(!visible)}
      >
        <Icon size={19} />
      </button>
    </div>
  );
}
