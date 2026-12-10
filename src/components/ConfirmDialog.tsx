import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { registerModal } from '../lib/modal';

interface Props {
  title: string;
  message: string;
  confirmLabel: string;
  requireText?: string;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({ title, message, confirmLabel, requireText, onConfirm, onCancel }: Props) {
  const [typed, setTyped] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const allowed = !requireText || typed.trim().toUpperCase() === requireText;

  useEffect(() => registerModal(), []);
  useEffect(() => {
    (inputRef.current ?? confirmRef.current)?.focus();
  }, []);

  const handleKey = (event: KeyboardEvent) => {
    event.stopPropagation();
    if (event.key === 'Escape') {
      event.preventDefault();
      onCancel();
    } else if (event.key === 'Enter' && allowed) {
      event.preventDefault();
      onConfirm();
    }
  };

  return (
    <div className="modal-backdrop" onKeyDown={handleKey} role="presentation">
      <div className="modal" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title">
        <h2 id="confirm-title">{title}</h2>
        <p>{message}</p>
        {requireText && (
          <label className="field">
            <span>Type {requireText} to confirm</span>
            <input ref={inputRef} value={typed} onChange={(event) => setTyped(event.target.value)} autoComplete="off" />
          </label>
        )}
        <div className="modal-actions">
          <button type="button" className="btn btn-ghost" onClick={onCancel}>
            Cancel
          </button>
          <button ref={confirmRef} type="button" className="btn btn-danger" disabled={!allowed} onClick={onConfirm}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
