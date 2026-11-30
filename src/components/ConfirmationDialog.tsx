import { useId, useLayoutEffect, useRef, type RefObject } from 'react';
import './FitnessProfile.css';
import './HomeRecordConfirmations.css';

interface ConfirmationProps {
  kind: 'discard' | 'signout';
  context?: 'home';
  title: string;
  description: string;
  draftWarning?: string;
  cancelLabel: string;
  confirmLabel: string;
  pending?: boolean;
  error?: string;
  returnFocus?: RefObject<HTMLButtonElement | null>;
  onCancel: () => void;
  onConfirm: () => void;
}

export default function ConfirmationDialog({ kind, context, title, description, draftWarning, cancelLabel, confirmLabel,
  pending = false, error, returnFocus, onCancel, onConfirm }: ConfirmationProps) {
  const id = useId();
  const ref = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const confirm = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    const trigger = returnFocus?.current;
    dialog.showModal();
    cancel.current?.focus({ preventScroll: true });
    return () => {
      dialog.close();
      if (trigger?.isConnected) trigger.focus({ preventScroll: true });
    };
  }, [returnFocus]);

  useLayoutEffect(() => {
    if (error) confirm.current?.focus({ preventScroll: true });
  }, [error]);

  return <dialog ref={ref} className="profile-dialog" role="dialog" aria-modal="true"
    data-discard-draft={kind === 'discard' ? true : undefined} data-draft-context={context}
    data-signout-confirmation={kind === 'signout' ? true : undefined}
    aria-labelledby={id + '-title'} aria-describedby={id + '-description' + (draftWarning ? ' ' + id + '-draft' : '')}
    onCancel={event => { event.preventDefault(); if (!pending) onCancel(); }}
    onClick={event => { if (!pending && event.target === event.currentTarget) onCancel(); }}>
    <div className="profile-dialog-body">
      <h2 id={id + '-title'} className="profile-section-title">{title}</h2>
      <p id={id + '-description'} className="profile-muted">{description}</p>
      {draftWarning && <p id={id + '-draft'} className="profile-muted">{draftWarning}</p>}
      {error && <p role="alert" className="session-signout-error">{error}</p>}
      <div className="profile-actions profile-form-actions">
        <button ref={cancel} type="button" disabled={pending} className="profile-button profile-button-neutral" onClick={onCancel}>{cancelLabel}</button>
        <button ref={confirm} type="button" disabled={pending} aria-busy={pending || undefined}
          className="profile-button profile-button-danger" onClick={onConfirm}>{confirmLabel}</button>
      </div>
    </div>
  </dialog>;
}
