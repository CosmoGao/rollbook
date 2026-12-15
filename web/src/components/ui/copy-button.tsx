import React, { useEffect, useRef, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { clsx } from 'clsx';
import { copyText } from '../../lib/format';

export type CopyButtonProps = {
  value: string;
  en?: boolean;
  label?: string;
  copiedLabel?: string;
  ariaLabel?: string;
  iconOnly?: boolean;
  revealOnHover?: boolean;
  stopPropagation?: boolean;
  preventDefault?: boolean;
  variant?: 'ghost' | 'outline';
  className?: string;
  onCopied?: (ok: boolean) => void;
};

/**
 * 统一轻量复制按钮：点击触发剪贴板复制、全局 Toast 与瞬态「已复制 ✓」状态反馈。
 */
export function CopyButton({
  value,
  en,
  label,
  copiedLabel,
  ariaLabel,
  iconOnly = false,
  revealOnHover = false,
  stopPropagation = false,
  preventDefault = false,
  variant = 'ghost',
  className,
  onCopied,
}: CopyButtonProps) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);
  const resolvedEn = en ?? document.documentElement.lang.startsWith('en');
  const idleText = label ?? (resolvedEn ? 'Copy' : '复制');
  const doneText = copiedLabel ?? (resolvedEn ? 'Copied ✓' : '已复制 ✓');
  const accessibleName = ariaLabel ?? (iconOnly ? idleText : undefined);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  const handleClick = async (event: React.MouseEvent<HTMLButtonElement>) => {
    if (preventDefault) event.preventDefault();
    if (stopPropagation) event.stopPropagation();
    const ok = await copyText(value, { en: resolvedEn });
    onCopied?.(ok);
    if (ok) {
      setCopied(true);
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => {
        setCopied(false);
        timerRef.current = null;
      }, 1800);
    }
  };

  const handleKeyEvent = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if ((stopPropagation || preventDefault) && (event.key === 'Enter' || event.key === ' ')) {
      event.stopPropagation();
    }
  };

  return (
    <button
      type="button"
      className={clsx(
        'copy-button',
        iconOnly ? 'copy-icon-btn' : 'copy-label-btn',
        variant === 'outline' ? 'copy-btn-outline' : 'copy-btn-ghost',
        revealOnHover && 'reveal-on-hover',
        copied && 'is-copied',
        className
      )}
      aria-label={accessibleName}
      title={copied ? doneText : ariaLabel ?? idleText}
      data-copied={copied ? 'true' : 'false'}
      onClick={(event) => void handleClick(event)}
      onKeyDown={handleKeyEvent}
      onKeyUp={handleKeyEvent}
    >
      {copied ? (
        <Check size={14} aria-hidden="true" />
      ) : (
        <Copy size={14} aria-hidden="true" />
      )}
      {!iconOnly && <span>{copied ? doneText : idleText}</span>}
    </button>
  );
}
