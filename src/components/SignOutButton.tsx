import { useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import toast from 'react-hot-toast';
import ConfirmationDialog from './ConfirmationDialog';
import { access } from '../i18n/access.ts';
import type { Language } from '../i18n/language.ts';

interface SignOutButtonProps {
  children: ReactNode;
  className: string;
  signOut: () => Promise<void>;
  disabled?: boolean;
  hasDraft?: boolean;
  onPendingChange?: (pending: boolean) => void;
  language?: Language;
}

export default function SignOutButton({ children, className, signOut, disabled, hasDraft, onPendingChange, language = 'es' }: SignOutButtonProps) {
  const copy = access[language].signOut;
  const trigger = useRef<HTMLButtonElement>(null);
  const inFlight = useRef(false);
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  async function confirm() {
    if (inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    onPendingChange?.(true);
    setFailed(false);
    try {
      await signOut();
      setOpen(false);
      toast.success(copy.success, { style: { background: '#161b22', color: '#fff' } });
    } catch {
      setFailed(true);
    } finally {
      inFlight.current = false;
      setPending(false);
      onPendingChange?.(false);
    }
  }

  return <>
    <button ref={trigger} className={className} type="button" aria-haspopup="dialog" disabled={disabled || pending}
      onClick={() => { setFailed(false); setOpen(true); }}>{children}</button>
    {open && createPortal(<ConfirmationDialog kind="signout" title={copy.title}
      description={copy.description}
      draftWarning={hasDraft ? copy.draftWarning : undefined}
      cancelLabel={copy.cancel} confirmLabel={pending ? copy.pending : copy.action}
      pending={pending} error={failed ? copy.error : undefined} returnFocus={trigger}
      onCancel={() => { if (!inFlight.current) setOpen(false); }} onConfirm={confirm} />, document.body)}
  </>;
}
