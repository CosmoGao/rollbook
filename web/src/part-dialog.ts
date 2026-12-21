import { openConfirm } from './components/ui/dialog-service';

export async function confirmPartDiscard(en: boolean) {
  // 确认框会临时接管焦点，继续编辑时保留原控件和选区。
  const field = document.activeElement;
  const input = field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement ? field : null;
  const start = input?.selectionStart;
  const end = input?.selectionEnd;
  const direction = input?.selectionDirection;
  const discard = await openConfirm({
    title: en ? 'Discard unsaved changes?' : '放弃未保存的修改？',
    confirmLabel: en ? 'Discard' : '放弃修改',
    cancelLabel: en ? 'Keep editing' : '继续编辑',
  });
  if (!discard && field instanceof HTMLElement && field.isConnected) {
    field.focus();
    if (start != null && end != null) input?.setSelectionRange(start, end, direction ?? undefined);
  }
  return discard;
}
