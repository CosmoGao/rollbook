import React, { useEffect, useId, useRef, useState } from 'react';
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
