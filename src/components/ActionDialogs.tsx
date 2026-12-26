import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

/**
 * Unified accessible confirmation dialog replacing native `window.confirm`.
 */
export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = '确认',
  cancelLabel = '取消',
  danger = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!open || !dialog) return;
    const prev = document.activeElement;
    if (!dialog.open) dialog.showModal();
    return () => {
      if (dialog.open) dialog.close();
      if (prev instanceof HTMLElement && prev.isConnected) prev.focus();
    };
  }, [open]);

  if (!open) return null;

  return createPortal(
    <dialog
      ref={ref}
      className="veloct-dialog"
      aria-labelledby="veloct-confirm-title"
      onCancel={(event) => {
        event.preventDefault();
        onCancel();
      }}
    >
      <header className="veloct-dialog__header">
        <h2 id="veloct-confirm-title">{title}</h2>
        <button type="button" className="icon-btn" aria-label="关闭" onClick={onCancel}>
          <X size={16} />
        </button>
      </header>
      <div className="veloct-dialog__body">
        <p>{description}</p>
      </div>
      <footer className="veloct-dialog__footer">
        <button type="button" onClick={onCancel}>
          {cancelLabel}
        </button>
        <button type="button" className={danger ? 'danger' : 'primary'} onClick={onConfirm}>
          {confirmLabel}
        </button>
      </footer>
    </dialog>,
    document.body,
  );
}

/**
 * Unified accessible single-input dialog replacing native `window.prompt`.
 */
export function InputDialog({
  open,
  title,
  label,
  placeholder,
  initialValue = '',
  confirmLabel = '确定',
  cancelLabel = '取消',
  onSubmit,
  onCancel,
}: {
  open: boolean;
  title: string;
  label: string;
  placeholder?: string;
  initialValue?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  onSubmit: (value: string) => void;
  onCancel: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState(initialValue);

  useEffect(() => {
    if (!open) return;
    setValue(initialValue);
    const dialog = ref.current;
    if (!dialog) return;
    const prev = document.activeElement;
    if (!dialog.open) dialog.showModal();
    requestAnimationFrame(() => inputRef.current?.focus());
    return () => {
      if (dialog.open) dialog.close();
      if (prev instanceof HTMLElement && prev.isConnected) prev.focus();
    };
  }, [open, initialValue]);

  if (!open) return null;

  return createPortal(
    <dialog
      ref={ref}
      className="veloct-dialog"
      aria-labelledby="veloct-input-title"
      onCancel={(event) => {
        event.preventDefault();
        onCancel();
      }}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const trimmed = value.trim();
          if (trimmed) onSubmit(trimmed);
        }}
      >
        <header className="veloct-dialog__header">
          <h2 id="veloct-input-title">{title}</h2>
          <button type="button" className="icon-btn" aria-label="关闭" onClick={onCancel}>
            <X size={16} />
          </button>
        </header>
        <div className="veloct-dialog__body">
          <label className="veloct-dialog__field">
            <span>{label}</span>
            <input
              ref={inputRef}
              value={value}
              placeholder={placeholder}
              onChange={(event) => setValue(event.target.value)}
            />
          </label>
        </div>
        <footer className="veloct-dialog__footer">
          <button type="button" onClick={onCancel}>
            {cancelLabel}
          </button>
          <button type="submit" className="primary" disabled={!value.trim()}>
            {confirmLabel}
          </button>
        </footer>
      </form>
    </dialog>,
    document.body,
  );
}
