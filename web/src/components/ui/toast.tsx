import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';

export type ToastTone = 'neutral' | 'success' | 'warning' | 'danger';

export type ToastOptions = {
  message: string;
  tone?: ToastTone;
  duration?: number;
};

type ToastItem = {
  id: number;
  message: string;
  tone: ToastTone;
  duration: number;
};

type Listener = (items: ToastItem[]) => void;

let nextId = 1;
let items: ToastItem[] = [];
const listeners = new Set<Listener>();
const timers = new Map<number, ReturnType<typeof setTimeout>>();

function emit() {
  const snapshot = [...items];
  listeners.forEach((listener) => listener(snapshot));
}

export function dismissToast(id: number) {
  const timer = timers.get(id);
  if (timer) {
    clearTimeout(timer);
    timers.delete(id);
  }
  items = items.filter((item) => item.id !== id);
  emit();
}

export function showToast({ message, tone = 'neutral', duration = 4500 }: ToastOptions): number {
  const id = nextId++;
  items = [...items.slice(-2), { id, message, tone, duration }];
  emit();
  if (duration > 0) {
    timers.set(
      id,
      setTimeout(() => {
        dismissToast(id);
      }, duration)
    );
  }
  return id;
}

export function ToastHost() {
  const [list, setList] = useState<ToastItem[]>(items);

  useEffect(() => {
    listeners.add(setList);
    return () => {
      listeners.delete(setList);
    };
  }, []);

  if (!list.length) return null;

  const en = document.documentElement.lang.startsWith('en');

  return (
    <div className="toast-viewport" aria-live="polite" aria-atomic="false">
      {list.map((item) => (
        <div
          key={item.id}
          role={item.tone === 'danger' ? 'alert' : 'status'}
          className={`ui-toast ui-toast-${item.tone}`}
        >
          <span className="ui-toast-message">{item.message}</span>
          <button
            type="button"
            className="ui-toast-close"
            aria-label={en ? 'Close notification' : '关闭提示'}
            onClick={() => dismissToast(item.id)}
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>
      ))}
    </div>
  );
}
