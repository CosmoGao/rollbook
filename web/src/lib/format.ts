import { showToast } from '../components/ui/toast';

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

/**
 * 将 ISO 时间字符串格式化为清晰易读的本地时间（YYYY-MM-DD HH:mm），
 * 建议配合 `<time dateTime={iso} title={iso} className="mono">` 使用以便悬停查看完整 UTC ISO。
 */
export function formatDateTime(iso?: string | null, en = false): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return String(iso);
  const year = date.getFullYear();
  const month = pad(date.getMonth() + 1);
  const day = pad(date.getDate());
  const hour = pad(date.getHours());
  const minute = pad(date.getMinutes());
  if (en) return `${year}-${month}-${day} ${hour}:${minute}`;
  return `${year}-${month}-${day} ${hour}:${minute}`;
}

/**
 * 统一剪贴板复制（优先 Clipboard API，不支持时回退 textarea + execCommand），
 * 默认通过全局 Toast 给出瞬态反馈。
 */
export async function copyText(
  text: string,
  options?: { en?: boolean; silent?: boolean }
): Promise<boolean> {
  const en = options?.en ?? document.documentElement.lang.startsWith('en');
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
    } else {
      const input = document.createElement('textarea');
      input.value = text;
      input.style.position = 'fixed';
      input.style.opacity = '0';
      document.body.append(input);
      input.select();
      const ok = document.execCommand('copy');
      input.remove();
      if (!ok) throw new Error('copy failed');
    }
    if (!options?.silent) {
      showToast({ message: en ? 'Copied ✓' : '已复制 ✓', tone: 'success' });
    }
    return true;
  } catch {
    if (!options?.silent) {
      showToast({
        message: en ? 'Copy failed; copy manually' : '复制失败，请手动复制',
        tone: 'danger',
      });
    }
    return false;
  }
}
