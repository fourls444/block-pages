export function formatDateTime(iso: string | undefined): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('th-TH', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function roleLabel(role: string | undefined): string {
  switch (role) {
    case 'super_admin':
      return 'Super Admin';
    case 'general_user':
      return 'General User';
    case 'owner':
      return 'เจ้าของ';
    case 'editor':
      return 'Editor';
    case 'viewer':
      return 'Viewer';
    default:
      return role ?? '';
  }
}

export function statusLabel(status: string | undefined): string {
  switch (status) {
    case 'pending':
      return 'รออนุมัติ';
    case 'active':
      return 'ใช้งานได้';
    case 'disabled':
      return 'ถูกระงับ';
    default:
      return status ?? '';
  }
}
