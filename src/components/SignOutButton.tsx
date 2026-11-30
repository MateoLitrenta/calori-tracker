import { useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import ConfirmationDialog from './ConfirmationDialog';

interface SignOutButtonProps {
  children: ReactNode;
  className: string;
  signOut: () => Promise<void>;
  disabled?: boolean;
  hasDraft?: boolean;
  onPendingChange?: (pending: boolean) => void;
}

export default function SignOutButton({ children, className, signOut, disabled, hasDraft, onPendingChange }: SignOutButtonProps) {
  const trigger = useRef<HTMLButtonElement>(null);
  const inFlight = useRef(false);
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  async function confirm() {
    if (inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    onPendingChange?.(true);
    setError('');
    try {
      await signOut();
      setOpen(false);
    } catch {
      setError('No pudimos cerrar la sesión. Intentá nuevamente.');
    } finally {
      inFlight.current = false;
      setPending(false);
      onPendingChange?.(false);
    }
  }

  return <>
    <button ref={trigger} className={className} type="button" aria-haspopup="dialog" disabled={disabled || pending}
      onClick={() => { setError(''); setOpen(true); }}>{children}</button>
    {open && createPortal(<ConfirmationDialog kind="signout" title="¿Cerrar sesión?"
      description="Podrás volver a iniciar sesión cuando quieras. Tus registros guardados se conservarán."
      draftWarning={hasDraft ? 'Se perderán los cambios sin guardar.' : undefined}
      cancelLabel="Cancelar" confirmLabel={pending ? 'Cerrando sesión…' : 'Cerrar sesión'}
      pending={pending} error={error} returnFocus={trigger}
      onCancel={() => { if (!inFlight.current) setOpen(false); }} onConfirm={confirm} />, document.body)}
  </>;
}
