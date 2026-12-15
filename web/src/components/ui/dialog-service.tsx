import React, { useEffect, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { Button } from './button';
import { ToastHost } from './toast';

export type ConfirmOptions = {
  title: string;
  description?: string;
  target?: string;
  consequence?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
};

export type PromptOptions = {
  title: string;
  description?: string;
  label: string;
  placeholder?: string;
  defaultValue?: string;
  required?: boolean;
  confirmLabel?: string;
  cancelLabel?: string;
  presets?: string[];
};

type DialogRequest =
  | { kind: 'confirm'; options: ConfirmOptions; resolve: (value: boolean) => void }
  | { kind: 'prompt'; options: PromptOptions; resolve: (value: string | null) => void };

type Listener = (request: DialogRequest | null) => void;

const queue: DialogRequest[] = [];
let activeRequest: DialogRequest | null = null;
const listeners = new Set<Listener>();

function emit() {
  listeners.forEach((listener) => listener(activeRequest));
}

function advance() {
  if (activeRequest || !queue.length) return;
  activeRequest = queue.shift() || null;
  emit();
}

function settle(result: boolean | string | null) {
  const current = activeRequest;
  if (!current) return;
  activeRequest = null;
  emit();
  if (current.kind === 'confirm') {
    current.resolve(Boolean(result));
  } else {
    current.resolve(typeof result === 'string' ? result : null);
  }
  advance();
}

export function openConfirm(options: ConfirmOptions): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    queue.push({ kind: 'confirm', options, resolve });
    advance();
  });
}

export function openPrompt(options: PromptOptions): Promise<string | null> {
  return new Promise<string | null>((resolve) => {
    queue.push({ kind: 'prompt', options, resolve });
    advance();
  });
}

function DialogServiceHost() {
  const [request, setRequest] = useState<DialogRequest | null>(activeRequest);
  const [inputValue, setInputValue] = useState('');
  const [inputError, setInputError] = useState('');
  const cancelRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    listeners.add(setRequest);
    return () => {
      listeners.delete(setRequest);
    };
  }, []);

  useEffect(() => {
    if (request?.kind === 'prompt') {
      setInputValue(request.options.defaultValue || '');
      setInputError('');
    }
  }, [request]);

  if (!request) return null;

  const en = document.documentElement.lang.startsWith('en');

  if (request.kind === 'confirm') {
    const {
      title,
      description,
      target,
      consequence,
      confirmLabel,
      cancelLabel,
      destructive = false,
    } = request.options;

    return (
      <Dialog.Root
        open
        onOpenChange={(open) => {
          if (!open) settle(false);
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="modal-backdrop service-modal-backdrop" />
          <Dialog.Content
            className="modal radix-modal service-modal confirm-dialog"
            onOpenAutoFocus={(event) => {
              if (destructive) {
                event.preventDefault();
                cancelRef.current?.focus();
              }
            }}
          >
            <Dialog.Close className="modal-close" aria-label={en ? 'Close' : '关闭'}>
              ×
            </Dialog.Close>
            <Dialog.Title asChild>
              <h2>{title}</h2>
            </Dialog.Title>
            {target && <p className="confirm-target mono">{target}</p>}
            {description && <Dialog.Description className="muted">{description}</Dialog.Description>}
            {consequence && <p className="confirm-consequence">{consequence}</p>}
            <div className="modal-actions">
              <Button
                ref={cancelRef}
                type="button"
                variant="outline"
                onClick={() => settle(false)}
              >
                {cancelLabel || (en ? 'Cancel' : '取消')}
              </Button>
              <Button
                type="button"
                variant={destructive ? 'destructive' : 'default'}
                onClick={() => settle(true)}
              >
                {confirmLabel || (en ? 'Confirm' : '确认')}
              </Button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    );
  }

  const {
    title,
    description,
    label,
    placeholder,
    required = true,
    confirmLabel,
    cancelLabel,
    presets,
  } = request.options;

  const submitPrompt = (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = inputValue.trim();
    if (required && !trimmed) {
      setInputError(en ? 'This field is required.' : '请填写必要说明。');
      inputRef.current?.focus();
      return;
    }
    settle(trimmed);
  };

  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) settle(null);
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="modal-backdrop service-modal-backdrop" />
        <Dialog.Content
          className="modal radix-modal service-modal prompt-dialog"
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            inputRef.current?.focus();
          }}
        >
          <Dialog.Close className="modal-close" aria-label={en ? 'Close' : '关闭'}>
            ×
          </Dialog.Close>
          <Dialog.Title asChild>
            <h2>{title}</h2>
          </Dialog.Title>
          {description && <Dialog.Description className="muted">{description}</Dialog.Description>}
          <form onSubmit={submitPrompt} noValidate>
            <label htmlFor="service-prompt-input">
              <span>{label}</span>
              <input
                ref={inputRef}
                id="service-prompt-input"
                type="text"
                value={inputValue}
                placeholder={placeholder}
                required={required}
                aria-invalid={Boolean(inputError)}
                aria-describedby={inputError ? 'service-prompt-error' : undefined}
                onChange={(event) => {
                  setInputValue(event.target.value);
                  if (inputError) setInputError('');
                }}
              />
            </label>
            {inputError && (
              <p id="service-prompt-error" className="field-error" role="alert">
                {inputError}
              </p>
            )}
            {!!presets?.length && (
              <div className="prompt-presets" role="group" aria-label={en ? 'Quick reasons' : '快捷原因'}>
                {presets.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    className="prompt-preset-chip"
                    onClick={() => {
                      setInputValue(preset);
                      setInputError('');
                      inputRef.current?.focus();
                    }}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            )}
            <div className="modal-actions">
              <Button type="button" variant="outline" onClick={() => settle(null)}>
                {cancelLabel || (en ? 'Cancel' : '取消')}
              </Button>
              <Button type="submit">
                {confirmLabel || (en ? 'Confirm' : '确认')}
              </Button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function AppOverlayHost() {
  return (
    <>
      <DialogServiceHost />
      <ToastHost />
    </>
  );
}
