import { useEffect, useRef, useState, type FormEvent, type MouseEvent } from 'react';
import { recovery } from '../i18n/recovery';
import { useDocumentLanguage } from '../i18n/useDocumentLanguage';
import type { RecoveryAccess } from '../lib/passwordRecovery';
import type { PasswordUpdateResult } from '../lib/mobileRecoveryPassword';
import { supabase } from '../lib/supabase';
import { NATIVE_BACK_EVENT } from '../lib/nativeNavigation.ts';
import ThemeToggle from './ThemeToggle';

async function updateWebPassword(owner: string, password: string): Promise<PasswordUpdateResult> {
  const { data } = await supabase.auth.getSession();
  if (data.session?.user.id !== owner) return { error: { status: 401 } };
  return supabase.auth.updateUser({ password });
}

export default function PasswordRecoveryPage({ access, onNavigate, onUpdatePassword }: {
  access: RecoveryAccess;
  onNavigate?: (path: '/login' | '/app') => void;
  onUpdatePassword?: (password: string) => Promise<PasswordUpdateResult>;
}) {
  const language = useDocumentLanguage();
  const copy = recovery[language];
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [error, setError] = useState<'short' | 'mismatch' | 'weak' | 'same' | 'failure'>();
  const [status, setStatus] = useState<'editing' | 'saving' | 'done' | 'expired'>('editing');
  const inFlight = useRef(false);
  const follow = (event: MouseEvent<HTMLAnchorElement>, path: '/login' | '/app') => {
    if (!onNavigate || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (!inFlight.current && access.status !== 'checking') onNavigate(path);
  };

  useEffect(() => {
    if (!onNavigate) return;
    const onBack = (event: Event) => {
      if (event.defaultPrevented) return;
      event.preventDefault();
      if (!inFlight.current && access.status !== 'checking') onNavigate('/login');
    };
    window.addEventListener(NATIVE_BACK_EVENT, onBack);
    return () => window.removeEventListener(NATIVE_BACK_EVENT, onBack);
  }, [onNavigate, access.status]);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (access.status !== 'ready' || status !== 'editing' || inFlight.current) return;
    if (password.length < 6) { setError('short'); return; }
    if (password !== confirmation) { setError('mismatch'); return; }
    inFlight.current = true;
    setError(undefined);
    setStatus('saving');
    try {
      const { error: failure } = await (onUpdatePassword
        ? onUpdatePassword(password)
        : updateWebPassword(access.owner, password));
      if (failure) {
        if (failure.status === 401 || failure.code === 'session_not_found') { setStatus('expired'); return; }
        setError(failure.code === 'weak_password' ? 'weak' : failure.code === 'same_password' ? 'same' : 'failure');
        setStatus('editing');
      } else {
        setPassword('');
        setConfirmation('');
        setStatus('done');
      }
    } catch { setError('failure'); setStatus('editing'); }
    finally { inFlight.current = false; }
  }

  const expired = access.status === 'expired' || status === 'expired';
  return <div className="auth-entry auth-page">
    <header className="auth-page-header">
      <a className="auth-back" href="/login" onClick={event => follow(event, '/login')}>{copy.back}</a>
      <ThemeToggle language={language} />
    </header>
    <main className="auth-page-content">
      <section className="auth-modal w-full max-w-md" aria-labelledby="reset-heading">
        <div className="auth-page-brand"><img src="/brand/calori-logo-symbol.png" alt="" className="brand-symbol brand-symbol-modal" /><span>Calori</span></div>
        <div className="auth-page-intro">
          <h1 id="reset-heading">{expired ? copy.expired : status === 'done' ? copy.done : copy.heading}</h1>
          {access.status === 'checking' ? <p role="status">{copy.verifying}</p> :
            expired ? <p className="auth-secondary">{copy.expiredHint}</p> :
            status !== 'done' && <p className="auth-secondary">{copy.hint}</p>}
        </div>
        {status === 'done' && !expired && <div className="p-5"><a className="auth-primary block text-center p-3" href="/app" onClick={event => follow(event, '/app')}>{copy.continue}</a></div>}
        {access.status === 'ready' && !expired && status !== 'done' &&
          <form className="auth-form-scroll flex flex-col gap-5 p-5 sm:p-6" noValidate onSubmit={save} aria-busy={status === 'saving'}>
            <div className="flex flex-col gap-1"><label htmlFor="reset-password">{copy.password}</label>
              <input id="reset-password" type="password" autoComplete="new-password" required minLength={6} disabled={status === 'saving'}
                aria-invalid={error === 'short' || error === 'weak' || error === 'same'} aria-describedby={error ? 'reset-error' : undefined}
                value={password} onChange={event => { setPassword(event.target.value); setError(undefined); }} /></div>
            <div className="flex flex-col gap-1"><label htmlFor="reset-confirm">{copy.confirm}</label>
              <input id="reset-confirm" type="password" autoComplete="new-password" required disabled={status === 'saving'}
                aria-invalid={error === 'mismatch'} aria-describedby={error ? 'reset-error' : undefined}
                value={confirmation} onChange={event => { setConfirmation(event.target.value); setError(undefined); }} /></div>
            {error && <p id="reset-error" role="alert" className="auth-error">{copy[error]}</p>}
            <button type="submit" className="auth-primary w-full p-3" disabled={status === 'saving'}>{status === 'saving' ? copy.saving : copy.save}</button>
          </form>}
      </section>
    </main>
  </div>;
}
