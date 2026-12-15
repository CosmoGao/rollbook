import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { clsx } from 'clsx';

export type DropdownMenuProps = {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  triggerLabel: string;
  triggerTitle?: string;
  triggerClassName?: string;
  triggerContent: React.ReactNode;
  className?: string;
  menuClassName?: string;
  align?: 'left' | 'right';
  children: React.ReactNode;
};

function focusableMenuItems(container: HTMLElement | null): HTMLElement[] {
  if (!container) return [];
  return Array.from(
    container.querySelectorAll<HTMLElement>(
      '[role="menuitem"]:not([disabled]), [role="menuitemradio"]:not([disabled])'
    )
  ).filter((element) => element.offsetParent !== null);
}

export function DropdownMenu({
  open: controlledOpen,
  onOpenChange,
  triggerLabel,
  triggerTitle,
  triggerClassName,
  triggerContent,
  className,
  menuClassName,
  align = 'right',
  children,
}: DropdownMenuProps) {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const open = controlledOpen !== undefined ? controlledOpen : uncontrolledOpen;
  const setOpen = (next: boolean) => {
    if (controlledOpen === undefined) setUncontrolledOpen(next);
    onOpenChange?.(next);
  };

  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const openFocusTarget = useRef<'first' | 'last'>('first');
  const [menuLeft, setMenuLeft] = useState<number | null>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  useLayoutEffect(() => {
    if (!open) {
      setMenuLeft(null);
      return;
    }
    // 弹出层水平碰撞检测：按首选对齐方向定位，若越界则翻转并夹紧至视口 [8px, vw - 8px]
    const updatePosition = () => {
      const rootEl = rootRef.current;
      const triggerEl = triggerRef.current;
      const menuEl = menuRef.current;
      if (!rootEl || !triggerEl || !menuEl) return;

      const margin = 8;
      const viewportWidth = document.documentElement.clientWidth || window.innerWidth;
      const rootRect = rootEl.getBoundingClientRect();
      const triggerRect = triggerEl.getBoundingClientRect();
      const menuWidth = menuEl.getBoundingClientRect().width;

      let targetLeft = align === 'right' ? triggerRect.right - menuWidth : triggerRect.left;
      if (align === 'right' && targetLeft < margin) {
        targetLeft = triggerRect.left;
      } else if (align === 'left' && targetLeft + menuWidth > viewportWidth - margin) {
        targetLeft = triggerRect.right - menuWidth;
      }

      const maxLeft = Math.max(margin, viewportWidth - margin - menuWidth);
      const clampedLeft = Math.max(margin, Math.min(targetLeft, maxLeft));
      setMenuLeft(Number((clampedLeft - rootRect.left).toFixed(2)));
    };

    updatePosition();
    window.addEventListener('resize', updatePosition);
    return () => {
      window.removeEventListener('resize', updatePosition);
    };
  }, [open, align]);

  useEffect(() => {
    if (!open) return;
    const items = focusableMenuItems(menuRef.current);
    if (!items.length) return;
    const target = openFocusTarget.current === 'last' ? items[items.length - 1] : items[0];
    target?.focus();
    openFocusTarget.current = 'first';
  }, [open]);

  const onTriggerKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      openFocusTarget.current = event.key === 'ArrowUp' ? 'last' : 'first';
      setOpen(true);
    }
  };

  const onMenuKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const items = focusableMenuItems(menuRef.current);
    if (!items.length) return;
    const index = items.indexOf(document.activeElement as HTMLElement);
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      items[(index + 1) % items.length]?.focus();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      items[(index - 1 + items.length) % items.length]?.focus();
    } else if (event.key === 'Home') {
      event.preventDefault();
      items[0]?.focus();
    } else if (event.key === 'End') {
      event.preventDefault();
      items[items.length - 1]?.focus();
    } else if (event.key === 'Tab') {
      setOpen(false);
    }
  };

  return (
    <div className={clsx('dropdown-menu', className)} ref={rootRef}>
      <button
        ref={triggerRef}
        type="button"
        className={triggerClassName}
        aria-label={triggerLabel}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-controls={open ? menuId : undefined}
        title={triggerTitle}
        onClick={() => setOpen(!open)}
        onKeyDown={onTriggerKeyDown}
      >
        {triggerContent}
      </button>
      {open && (
        <div
          id={menuId}
          ref={menuRef}
          role="menu"
          className={clsx(
            'dropdown-popover',
            align === 'left' ? 'dropdown-align-left' : 'dropdown-align-right',
            menuClassName
          )}
          style={menuLeft !== null ? { left: `${menuLeft}px`, right: 'auto' } : undefined}
          onKeyDown={onMenuKeyDown}
        >
          {children}
        </div>
      )}
    </div>
  );
}

export function DropdownMenuSeparator() {
  return <div role="separator" className="dropdown-separator" />;
}
