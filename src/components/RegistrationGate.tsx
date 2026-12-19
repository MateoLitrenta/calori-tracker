import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { useAppStore } from '../hooks/useAppStore';
import { useLanguage } from '../i18n/languageContext';
import { access } from '../i18n/access';
import { supabase } from '../lib/supabase';
import { onboardingHandoff, type RegistrationState } from '../lib/onboardingHandoff.ts';
import { writeDraft, type Draft } from '../lib/onbDraft.ts';
import OnboardingPlans from './OnboardingPlans';
import RegistrationEntry from './RegistrationEntry';
import SignOutButton from './SignOutButton';

type Step = 'loading' | 'failed' | Extract<RegistrationState, {status:'pending'|'paywall'}>;

// A local dismissal receipt never grants a plan. It allows offline access to
// Home while the server acknowledges the close. The ticket is account-bound.
const receipt = (nonce: string) => 'calori-onb1-dismiss-' + nonce;
function dismissed(nonce: string) {
  try { return localStorage.getItem(receipt(nonce)) === '1'; } catch { return false; }
}

export default function RegistrationGate({ owner }: { owner: string }) {
  const { prepareRegisteredProfile, finishRegistration, signOut } = useAppStore();
  const { language } = useLanguage();
  const en = language === 'en';
  const [step, setStep] = useState<Step>('loading');
  const [attempt, setAttempt] = useState(0);
  const busy = useRef(false);
  const handoff = useMemo(() => onboardingHandoff(owner, {
    currentOwner: async () => (await supabase.auth.getSession()).data.session?.user.id,
    request: async params => {
      const { data, error } = await supabase.rpc('calori_onboarding_v1', params);
      if (error) throw Error('Profile unavailable');
      return data;
    },
  }), [owner]);

  function acknowledge(nonce: string) {
    try { localStorage.setItem(receipt(nonce), '1'); } catch { /* Fall back to the server. */ }
    void handoff.dismiss(nonce).then(() => localStorage.removeItem(receipt(nonce))).catch(() => {});
  }

  async function show(state: RegistrationState) {
    if (state.status === 'legacy') return finishRegistration(owner);
    if (state.status === 'pending') return setStep(state);
    await prepareRegisteredProfile();
    if (state.status === 'paywall') {
      if (!dismissed(state.nonce)) return setStep(state);
      acknowledge(state.nonce);
    }
    finishRegistration(owner, state.preferences);
  }

  const showLatest = useEffectEvent(show);
  useEffect(() => {
    let active = true;
    void handoff.resume().then(state => active ? showLatest(state) : undefined)
      .catch(() => { if (active) setStep('failed'); });
    return () => { active = false; };
  }, [handoff, attempt]);

  async function save(nonce: string, draft: Draft) {
    if (busy.current || nonce !== draft.nonce) return;
    busy.current = true;
    setStep('loading');
    try {
      await writeDraft({ ...draft, step: 'confirm' });
      await show(await handoff.complete(nonce, draft));
    } catch {
      setStep('failed');
    } finally {
      busy.current = false;
    }
  }

  if (step === 'loading' || step === 'failed') {
    return <main className="auth-entry min-h-dvh flex items-center justify-center p-4">
      <div className="auth-entry-card w-full max-w-sm text-center">
        {step === 'loading'
          ? <p role="status">{en ? 'Preparing your profile…' : 'Preparando tu perfil…'}</p>
          : <>
            <p role="alert">{en ? 'We could not confirm your profile. Check your connection and try again.'
              : 'No pudimos confirmar tu perfil. Revisá la conexión e intentá de nuevo.'}</p>
            <button type="button" className="auth-primary w-full mt-6 p-3" onClick={() => {
              setStep('loading'); setAttempt(n => n + 1);
            }}>{en ? 'Retry' : 'Reintentar'}</button>
            <SignOutButton language={language} className="auth-secondary p-3 min-h-11" signOut={signOut}>
              {access[language].signOut.action}
            </SignOutButton>
          </>}
      </div>
    </main>;
  }
  if (step.status === 'pending') {
    return <RegistrationEntry onLogin={() => { void signOut().catch(() => setStep('failed')); }}
      resume={{ nonce: step.nonce, save: draft => void save(step.nonce, draft) }} />;
  }
  return <OnboardingPlans language={language} onFinish={() => {
    if (busy.current) return;
    busy.current = true;
    acknowledge(step.nonce);
    finishRegistration(owner, step.preferences, true);
  }} />;
}
