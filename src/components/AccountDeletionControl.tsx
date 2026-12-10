import { useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import toast from 'react-hot-toast';
import { accountDeletionCopy } from '../i18n/accountDeletion.ts';
import type { Language } from '../i18n/language.ts';
import { supabase } from '../lib/supabase';
import { getMobileEnvironment, isNativePlatform } from '../lib/mobileEnvironment.ts';
import { NATIVE_BACK_EVENT } from '../lib/nativeNavigation.ts';
import {
  clearDeletedAccountStorage, createAccountDeletionTicket, discardAccountDeletionTicket,
  findAccountDeletionTicket, isAccountDeletionAvailable, requestAccountDeletion,
  type AccountDeletionTicket,
} from '../lib/accountDeletion.ts';
import { clearAvatarCacheForOwner } from './UserAvatar.tsx';
import './FitnessProfile.css';

export default function AccountDeletionControl({ owner, language, disabled, recoveryOnly = false }: {
  owner: string | null;
  language: Language;
  disabled?: boolean;
  recoveryOnly?: boolean;
}) {
  const copy = accountDeletionCopy[language];
  const beta = getMobileEnvironment()?.channel === 'beta';
  const support = (isNativePlatform() ? 'https://caloritracker.app' : '') +
    (language === 'en' ? '/delete-account-en' : '/delete-account');
  const [enabled, setEnabled] = useState(false);
  const [ticket, setTicket] = useState(() => findAccountDeletionTicket(owner));
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [reverify, setReverify] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ message: string; error: boolean } | null>(null);
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const action = useRef<HTMLButtonElement>(null);
  const passwordInput = useRef<HTMLInputElement>(null);
  const submitting = useRef(false);
  const canStart = enabled && !!owner && !recoveryOnly;
  const resuming = !!ticket && !reverify;

  useEffect(() => {
    if (recoveryOnly || beta) return;
    const request = new AbortController();
    void isAccountDeletionAvailable(request.signal).then(available => {
      if (!request.signal.aborted) setEnabled(available);
    });
    return () => request.abort();
  }, [beta, recoveryOnly]);

  function dismiss() {
    if (submitting.current) return;
    setOpen(false);
    setPassword('');
    setConfirmed(false);
    setFeedback(null);
  }

  useLayoutEffect(() => {
    if (!open || !dialog.current) return;
    const current = dialog.current;
    const button = trigger.current;
    current.showModal();
    close.current?.focus({ preventScroll: true });
    return () => {
      current.close();
      if (button?.isConnected) button.focus({ preventScroll: true });
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onBack = (event: Event) => { event.preventDefault(); dismiss(); };
    window.addEventListener(NATIVE_BACK_EVENT, onBack, true);
    return () => window.removeEventListener(NATIVE_BACK_EVENT, onBack, true);
  }, [open]);

  const failure = (message: string) => setFeedback({ message, error: true });
  useLayoutEffect(() => {
    if (!open || busy || !feedback) return;
    if (resuming) action.current?.focus({ preventScroll: true });
    else passwordInput.current?.focus({ preventScroll: true });
  }, [open, busy, feedback, resuming]);

  async function finish(current: AccountDeletionTicket) {
    try {
      // Read the local session, because getUser intentionally rejects a deleted account.
      const { data: { session }, error: sessionError } = await supabase.auth.getSession();
      if (sessionError && ![401, 403, 404].includes(sessionError.status ?? 0)) throw sessionError;
      if (session?.user.id === current.owner || (sessionError && owner === current.owner)) {
        // Supabase clears its platform-specific session storage even when logout returns 401/403/404.
        const { error } = await supabase.auth.signOut({ scope: 'local' });
        if (error) {
          const check = await supabase.auth.getSession();
          if (check.error || check.data.session?.user.id === current.owner) throw error;
        }
      }
      clearDeletedAccountStorage(current.owner);
      clearAvatarCacheForOwner(current.owner);
      discardAccountDeletionTicket(current);
      setTicket(findAccountDeletionTicket(owner));
      setOpen(false);
      toast.success(copy.completed);
    } catch {
      failure(copy.cleanupFailed);
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (submitting.current || (!resuming && (!canStart || !password || !confirmed))) return;
    submitting.current = true;
    setBusy(true);
    setFeedback(null);
    setPassword('');
    try {
      let operation = ticket;
      let start: { password: string; accessToken: string } | undefined;
      if (!resuming && owner) {
        const { data: { session }, error } = await supabase.auth.getSession();
        if (error || !session || session.user.id !== owner) { failure(copy.errors.unauthorized); return; }
        try { operation ??= createAccountDeletionTicket(owner); }
        catch { failure(copy.errors.local_unavailable); return; }
        setTicket(operation);
        start = { password, accessToken: session.access_token };
        setReverify(false);
      }
      if (!operation) return;
      const result = await requestAccountDeletion(operation, start);
      if (result.status === 'completed') {
        await finish(operation);
      } else if (result.status === 'pending') {
        setFeedback({ message: copy.pending, error: false });
      } else if (result.status === 'error') {
        if (result.code === 'not_found' && canStart) {
          // A lost response or an app restart may race with creation of the operation.
          // Reverify using the same proof rather than abandoning a possibly accepted request.
          setReverify(true);
          setConfirmed(false);
        } else if (start && ['verification_failed', 'commercial_blocked', 'invalid_request', 'unauthorized'].includes(result.code)) {
          if (ticket) setReverify(true);
          else {
            discardAccountDeletionTicket(operation);
            setTicket(null);
          }
          setConfirmed(false);
        }
        failure(copy.errors[result.code]);
      }
    } catch {
      failure(copy.errors.unavailable);
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  if (beta || (recoveryOnly && !ticket && !open)) return null;
  const link = <a href={support} className="profile-button profile-button-neutral">{copy.emailSupport}</a>;

  return <div className={recoveryOnly ? 'account-deletion-recovery' : 'profile-actions account-deletion-actions'}>
    {(enabled || ticket) && <button ref={trigger} type="button" disabled={disabled}
      className="profile-button profile-button-danger" onClick={() => setOpen(true)}>{ticket ? copy.recover : copy.title}</button>}
    {!recoveryOnly && link}
    {open && <dialog ref={dialog} className="profile-dialog account-deletion-dialog" aria-labelledby={id + '-title'}
      aria-describedby={id + '-description'} onCancel={event => { event.preventDefault(); dismiss(); }}>
      <form className="profile-dialog-body" onSubmit={submit}>
        <h2 id={id + '-title'} className="profile-section-title">{copy.title}</h2>
        <p id={id + '-description'} className="profile-muted">{resuming ? copy.resumeDescription : copy.description}</p>
        {!resuming && canStart && <>
          <p className="profile-muted">{copy.billing}</p>
          <fieldset disabled={busy} className="account-deletion-fields">
            <label className="profile-field">{copy.password}
              <input ref={passwordInput} type="password" name="current-password" autoComplete="current-password" required
                value={password} onChange={event => setPassword(event.target.value)} />
            </label>
            <label className="account-deletion-consent">
              <input type="checkbox" required checked={confirmed} onChange={event => setConfirmed(event.target.checked)} />
              {copy.confirmation}
            </label>
          </fieldset>
        </>}
        {feedback && <p className={feedback.error ? 'profile-reset-error' : 'profile-muted'}
          role={feedback.error ? 'alert' : 'status'}>{feedback.message}</p>}
        {busy && <p className="profile-muted" role="status">{copy.processing}</p>}
        <div className="profile-actions profile-form-actions">
          <button ref={close} type="button" disabled={busy} className="profile-button profile-button-neutral" onClick={dismiss}>
            {resuming || !canStart ? copy.close : copy.cancel}
          </button>
          {(resuming || canStart) && <button ref={action} type="submit" disabled={busy || (!resuming && (!confirmed || !password))} aria-busy={busy || undefined}
            className="profile-button profile-button-danger">{resuming ? copy.resume : copy.confirm}</button>}
        </div>
        {!busy && feedback?.error && link}
      </form>
    </dialog>}
  </div>;
}
