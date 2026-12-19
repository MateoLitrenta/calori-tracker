import { useState, useRef, useEffect, useCallback } from 'react';
import type { FormEvent } from 'react';
import { Capacitor } from '@capacitor/core';
import { ArrowLeft, X, Spinner, EnvelopeSimple } from '@phosphor-icons/react';
import { access, accessError, type AccessError } from '../i18n/access';
import { useLanguage } from '../i18n/languageContext';
import { supabase } from '../lib/supabase';
import { getMobileEnvironment } from '../lib/mobileEnvironment.ts';
import { NATIVE_BACK_EVENT } from '../lib/nativeNavigation.ts';
import toast from 'react-hot-toast';
import ThemeToggle from './ThemeToggle';
import './AuthEntry.css';

interface AuthModalProps {
  onClose: () => void;
  initialMode?: 'login' | 'register';
  onModeChange?: (mode: 'login' | 'register') => void;
  presentation?: 'modal' | 'page';
  registration?: { prepare: () => Promise<string>; rejected: () => Promise<void> };
}

export default function AuthModal({ onClose, initialMode = 'login', onModeChange, presentation = 'modal', registration: handoff }: AuthModalProps) {
  const mobile = getMobileEnvironment();
  const platform = Capacitor.getPlatform();
  const nativeBeta = import.meta.env?.MODE === 'int2' || mobile?.channel === 'beta' && (platform === 'android' || platform === 'ios');
  const { language } = useLanguage();
  const copy = access[language];
  const [isLogin, setIsLogin] = useState(initialMode === 'login');
  const [recovering, setRecovering] = useState(false);
  const [loading, setLoading] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<AccessError>();
  const [confirmationSent, setConfirmationSent] = useState(false);
  const busy = useRef(false);
  const panel = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const confirmationHeading = useRef<HTMLHeadingElement>(null);
  const recoveryFocus = useRef(false);
  const page = presentation === 'page';
  const confirmingBetaEmail = nativeBeta && !isLogin && !recovering;
  const emailOnly = recovering || confirmingBetaEmail;
  const registration = nativeBeta ? copy.betaConfirmation : handoff ? {
    title: copy.register.action, action: copy.register.action,
    description: language === 'en' ? 'Save your plan with a free account. No card required.'
      : 'Guardá tu plan con una cuenta gratuita. No necesitás tarjeta.',
  } : copy.register;
  const current = recovering ? copy.recovery : isLogin ? copy.login : registration;
  const emailInvalid = error === 'emailRequired' || error === 'emailInvalid';
  const passwordInvalid = error === 'passwordRequired' || error === 'passwordTooShort' || error === 'weakPassword';

  useEffect(() => {
    if (page) return;
    const previous = document.activeElement as HTMLElement | null;
    panel.current?.querySelector<HTMLInputElement>('input')?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
      if (event.key !== 'Tab') return;
      const nodes = panel.current?.querySelectorAll<HTMLElement>('button:not(:disabled), input, a[href]');
      if (!nodes?.length) return;
      const first = nodes[0], last = nodes[nodes.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); previous?.focus(); };
  }, [onClose, page]);

  useEffect(() => {
    if (confirmationSent) confirmationHeading.current?.focus();
    else if (recoveryFocus.current) {
      recoveryFocus.current = false;
      heading.current?.focus();
    }
  }, [confirmationSent, recovering]);

  const changeMode = useCallback((mode: 'login' | 'register') => {
    if (busy.current) return;
    setError(undefined); setConfirmationSent(false);
    // Android Beta still has a confirmation-only tab for invited accounts.
    if (onModeChange && !nativeBeta) onModeChange(mode);
    else setIsLogin(mode === 'login');
  }, [onModeChange, nativeBeta]);

  const changeRecovery = useCallback((show: boolean) => {
    if (busy.current) return;
    recoveryFocus.current = true;
    setError(undefined);
    setConfirmationSent(false);
    setRecovering(show);
  }, []);

  useEffect(() => {
    if (!mobile) return;
    const onBack = (event: Event) => {
      if (event.defaultPrevented) return;
      if (busy.current || recovering || confirmationSent || !page || handoff) {
        event.preventDefault();
        if (busy.current) return;
        if (recovering) changeRecovery(false);
        else if (confirmationSent) changeMode('login');
        else onClose();
      }
    };
    // A pending auth operation takes precedence over the parent page's back route.
    window.addEventListener(NATIVE_BACK_EVENT, onBack, true);
    return () => window.removeEventListener(NATIVE_BACK_EVENT, onBack, true);
  }, [mobile, recovering, confirmationSent, page, onClose, changeMode, changeRecovery, handoff]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy.current) return;
    const emailField = event.currentTarget?.elements.namedItem('email') as HTMLInputElement | null;
    const passwordField = event.currentTarget?.elements.namedItem('password') as HTMLInputElement | null;
    const emailError = !email.trim() ? 'emailRequired' : emailField?.validity.typeMismatch ? 'emailInvalid' : undefined;
    const passwordError = emailOnly || password.length >= 6 ? undefined : password ? 'passwordTooShort' : 'passwordRequired';
    if (emailError || passwordError) {
      setError(emailError ?? passwordError);
      (emailError ? emailField : passwordField)?.focus();
      return;
    }
    busy.current = true; setLoading(true); setError(undefined);
    try {
      if (recovering) {
        const redirectTo = mobile?.recoveryCallback ?? new URL('/reset-password', window.location.origin).href;
        const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo });
        // The same confirmation covers the account-specific outcomes.
        if (error && error.status !== 404 && !['user_not_found', 'email_not_confirmed', 'over_email_send_rate_limit'].includes(error.code ?? '')) {
          throw error;
        }
        setConfirmationSent(true);
      } else if (isLogin) {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        toast.success(copy.status.loggedIn);
        onClose();
      } else if (confirmingBetaEmail) {
        const { error } = await supabase.auth.resend({
          type: 'signup', email, options: { emailRedirectTo: mobile?.authCallback ?? new URL('/login', window.location.origin).href },
        });
        // The same acknowledgement covers missing, confirmed and rate-limited accounts.
        if (error && error.status !== 404 && error.status !== 429 &&
          error.code !== 'email_address_not_authorized') throw error;
        setConfirmationSent(true);
        setPassword('');
      } else {
        // Seal the local draft before Auth can fire SIGNED_IN, including on
        // another tab. Never send profile fields or consent in Auth metadata.
        const nonce = await handoff?.prepare();
        if (handoff && !nonce) throw Error('Missing registration ticket');
        const { data, error } = await supabase.auth.signUp({ email, password,
          ...(mobile || nonce ? { options: {
            ...(mobile ? { emailRedirectTo: mobile.authCallback } : {}),
            ...(nonce ? { data: { onb1: nonce } } : {}),
          } } : {}),
        });
        if (error) {
          await handoff?.rejected();
          throw error;
        }
        if (data.session) { toast.success(copy.status.signedUp); if (!handoff) onClose(); }
        else { setConfirmationSent(true); setPassword(''); }
      }
    } catch (error) {
      setError(recovering ? 'recoveryFailed' : accessError(error));
    } finally { busy.current = false; setLoading(false); }
  };

  return <div className={page ? 'auth-entry auth-page' : 'auth-overlay fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm'}>
    {page && <header className="auth-page-header">
      {!mobile || !isLogin || recovering ? <a href={mobile ? '/login' : '/'} onClick={event => {
        if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        if (busy.current) return;
        if (mobile && recovering) changeRecovery(false);
        else if (handoff && confirmationSent) changeMode('login');
        else onClose();
      }} className="auth-back"><ArrowLeft size={18} aria-hidden="true" /> {handoff ? (language === 'en' ? 'Back' : 'Volver') : mobile ? copy.recovery.back : copy.back}</a> : <span />}
      <ThemeToggle language={language} />
    </header>}
    <main className={page ? 'auth-page-content' : 'contents'}>
      <div ref={panel} className="auth-modal w-full max-w-md flex flex-col overflow-hidden" role={page ? undefined : 'dialog'} aria-modal={page ? undefined : true} aria-labelledby="auth-heading">
        <div className="auth-page-brand">
          <img src="/brand/calori-logo-symbol.png" alt="" className="brand-symbol brand-symbol-modal" />
          <span>{mobile?.channel === 'beta' ? 'Calori Beta' : 'Calori'}</span>
          {!page && <button type="button" onClick={onClose} aria-label={copy.close} className="auth-close ml-auto p-3"><X size={22} aria-hidden="true" /></button>}
        </div>
        <div className="auth-page-intro">
          <h1 id="auth-heading" ref={heading} tabIndex={-1}>{current.title}</h1>
          <p className="auth-secondary">{current.description}</p>
        </div>
        {!recovering && <div className="auth-modal-header flex shrink-0 gap-5 px-6">
          <button type="button" disabled={loading} onClick={() => changeMode('login')} className={`auth-tab text-sm font-medium ${isLogin ? 'auth-tab-active' : ''}`} aria-pressed={isLogin}>{copy.login.action}</button>
          <button type="button" disabled={loading} onClick={() => changeMode('register')} className={`auth-tab text-sm font-medium ${!isLogin ? 'auth-tab-active' : ''}`} aria-pressed={!isLogin}>{nativeBeta ? copy.betaConfirmation.tab : copy.register.action}</button>
        </div>}
        <div className="auth-form-scroll min-h-0 overflow-y-auto p-5 sm:p-6">
          {confirmationSent ? <div className="auth-confirmation" role="status">
            <EnvelopeSimple size={32} aria-hidden="true" />
            <h2 ref={confirmationHeading} tabIndex={-1}>{copy.registrationConfirmation.title}</h2>
            <p className="auth-secondary">{recovering ? copy.recovery.confirmation : confirmingBetaEmail ? copy.betaConfirmation.confirmation
              : !handoff ? copy.registrationConfirmation.description
              : language === 'en' ? 'If registration is available, open the link in your email and sign in on this device to finish saving your profile.'
              : 'Si el registro está disponible, abrí el enlace de tu correo e iniciá sesión en este dispositivo para terminar de guardar tu perfil.'}</p>
            <button type="button" className="auth-primary w-full py-3 px-4" onClick={() => recovering ? changeRecovery(false) : changeMode('login')}>
              {recovering ? copy.recovery.back : copy.registrationConfirmation.action}
            </button>
          </div> : <form noValidate onSubmit={handleSubmit} aria-busy={loading} className="flex flex-col gap-5">
            <div className="flex flex-col gap-1">
              <label htmlFor="auth-email">{copy.email.label}</label>
              <input id="auth-email" name="email" type="email" autoComplete="email" required value={email} placeholder={copy.email.placeholder}
                onChange={event => { setEmail(event.target.value); if (emailInvalid) setError(undefined); }} disabled={loading}
                aria-invalid={emailInvalid || undefined} aria-describedby={emailInvalid ? 'auth-form-error' : undefined} />
            </div>
            {!emailOnly && <div className="flex flex-col gap-1">
              <label htmlFor="auth-password">{copy.password.label}</label>
              <input id="auth-password" name="password" type="password" autoComplete={isLogin ? 'current-password' : 'new-password'} required minLength={6}
                value={password} onChange={event => { setPassword(event.target.value); if (passwordInvalid) setError(undefined); }}
                placeholder={isLogin ? copy.password.currentPlaceholder : copy.password.newPlaceholder} disabled={loading}
                aria-invalid={passwordInvalid || undefined} aria-describedby={passwordInvalid ? 'auth-form-error' : undefined} />
            </div>}
            {error && <p id="auth-form-error" role="alert" className="auth-error">{copy.errors[error]}</p>}
            <button type="submit" disabled={loading} className="auth-primary mt-2 w-full flex items-center justify-center py-3 px-4 font-medium disabled:cursor-not-allowed">
              {loading ? <><Spinner size={20} className="animate-spin mr-2" aria-hidden="true" /> {copy.pending}</> : current.action}
            </button>
            {isLogin && <button type="button" className="auth-recovery-link" disabled={loading}
              onClick={() => changeRecovery(!recovering)}>{recovering ? copy.recovery.back : copy.recovery.trigger}</button>}
          </form>}
        </div>
      </div>
    </main>
  </div>;
}
