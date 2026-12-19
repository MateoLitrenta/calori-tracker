import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  ChatCircleDots,
  Check,
  CheckCircle,
  Barbell,
  ForkKnife,
  SignOut,
  Sparkle,
  Spinner,
  SquaresFour,
} from '@phosphor-icons/react';
import type { UserProfile, UserSex } from '../types';
import { access } from '../i18n/access';
import { interpolate } from '../i18n/language';
import { useLanguage } from '../i18n/languageContext';
import { onboarding, type RegistrationPreference } from '../i18n/onboarding';
import ThemeToggle from './ThemeToggle';
import SignOutButton from './SignOutButton';
import './Onboarding.css';

type ProfileDetails = Pick<UserProfile, 'name' | 'age' | 'sex' | 'height' | 'weight'>;
type ProfileDraft = { name: string; age: string; sex: UserSex | ''; height: string; weight: string };
type FieldErrors = Partial<Record<keyof ProfileDraft, true>>;

interface OnboardingProps {
  profile: UserProfile;
  onComplete: (details: ProfileDetails) => Promise<void>;
  onSignOut: () => Promise<void>;
}

const fieldOrder: (keyof ProfileDraft)[] = ['name', 'age', 'sex', 'height', 'weight'];
const preferences = [
  { value: 'meals', icon: ForkKnife },
  { value: 'workouts', icon: Barbell },
  { value: 'both', icon: SquaresFour },
] as const;

function initialNumber(value: number): string {
  return Number.isFinite(value) && value > 0 ? String(value) : '';
}

function validateDraft(draft: ProfileDraft): FieldErrors {
  const errors: FieldErrors = {};
  if (!draft.name.trim()) errors.name = true;
  const age = Number(draft.age);
  if (!draft.age.trim() || !Number.isFinite(age) || age < 18 || age > 120 || !Number.isInteger(age)) {
    errors.age = true;
  }
  if (draft.sex !== 'Masculino' && draft.sex !== 'Femenino') errors.sex = true;
  const height = Number(draft.height);
  if (!draft.height.trim() || !Number.isFinite(height) || height <= 0) {
    errors.height = true;
  }
  const weight = Number(draft.weight);
  if (!draft.weight.trim() || !Number.isFinite(weight) || weight <= 0) {
    errors.weight = true;
  }
  return errors;
}

export default function Onboarding({ profile, onComplete, onSignOut }: OnboardingProps) {
  const { language } = useLanguage();
  const copy = onboarding[language];
  const signOutCopy = access[language].signOut;
  const [step, setStep] = useState(0);
  const [draft, setDraft] = useState<ProfileDraft>(() => ({
    name: profile.name || '',
    age: initialNumber(profile.age),
    sex: profile.sex === 'Masculino' || profile.sex === 'Femenino' ? profile.sex : '',
    height: initialNumber(profile.height),
    weight: initialNumber(profile.weight),
  }));
  const [preference, setPreference] = useState<RegistrationPreference>('both');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [requestError, setRequestError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [completed, setCompleted] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const previousStep = useRef(step);
  const requestInFlight = useRef(false);
  const completionSucceeded = useRef(false);
  const busy = saving || signingOut;
  const toolCopy = copy.toolsByPreference[preference];

  useEffect(() => {
    if (previousStep.current !== step) {
      headingRef.current?.focus();
      previousStep.current = step;
    }
  }, [step]);

  function updateField(field: keyof ProfileDraft, value: string) {
    setDraft((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
  }

  function validateProfile(): boolean {
    const nextErrors = validateDraft(draft);
    setErrors(nextErrors);
    const firstInvalidField = fieldOrder.find((field) => nextErrors[field]);
    if (firstInvalidField) {
      setStep(0);
      const element = formRef.current?.elements.namedItem(firstInvalidField);
      if (element instanceof HTMLElement) element.focus();
      return false;
    }
    return true;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (requestInFlight.current || signingOut || completionSucceeded.current) return;
    setRequestError(false);
    if (step === 0 && !validateProfile()) return;
    if (step < 3) {
      if (step === 0) setDraft((current) => ({ ...current, name: current.name.trim() }));
      setStep((current) => current + 1);
      return;
    }
    if (!validateProfile()) return;
    requestInFlight.current = true;
    setSaving(true);
    try {
      await onComplete({
        name: draft.name.trim(),
        age: Number(draft.age),
        sex: draft.sex as UserSex,
        height: Number(draft.height),
        weight: Number(draft.weight),
      });
      completionSucceeded.current = true;
      setCompleted(true);
    } catch {
      setRequestError(true);
    } finally {
      requestInFlight.current = false;
      setSaving(false);
    }
  }

  const currentStep = copy.steps[step];
  const description = 'description' in currentStep ? currentStep.description : toolCopy.intro;

  return (
    <div className="calori-onboarding">
      <header className="onboarding-topbar">
        <div className="onboarding-brand" aria-label="Calori">
          <img src="/brand/calori-logo-symbol.png" alt="" width="40" height="40" />
          <span>Calori</span>
        </div>
        <div className="onboarding-topbar-actions">
          <SignOutButton
            className="onboarding-signout"
            signOut={onSignOut}
            language={language}
            onPendingChange={setSigningOut}
            disabled={busy}
          >
            <SignOut size={18} aria-hidden="true" />
            <span>{signingOut ? signOutCopy.buttonPending : signOutCopy.action}</span>
          </SignOutButton>
          <ThemeToggle language={language} />
        </div>
      </header>

      <main className="onboarding-main">
        <div className="onboarding-progress">
          <p>{interpolate(copy.progress, { step: step + 1, total: copy.steps.length })} <span aria-hidden="true">·</span> {currentStep.label}</p>
          <ol aria-label={copy.progressLabel}>
            {copy.steps.map(({ label }, index) => (
              <li key={index} aria-current={index === step ? 'step' : undefined} className={index <= step ? 'is-reached' : ''}>
                <span className="onboarding-sr-only">{index < step ? interpolate(copy.stepCompleted, { label }) : label}</span>
              </li>
            ))}
          </ol>
        </div>

        <section className={`onboarding-panel${step === 3 ? ' onboarding-panel-ready' : ''}`} aria-labelledby="onboarding-heading">
          <div className="onboarding-intro">
            {step === 3 && <div className="onboarding-ready-icon"><Check size={32} weight="bold" aria-hidden="true" /></div>}
            <p className="onboarding-eyebrow">{step === 3 ? copy.readyEyebrow : copy.eyebrow}</p>
            <h1 id="onboarding-heading" ref={headingRef} tabIndex={-1}>{currentStep.title}</h1>
            <p className="onboarding-description">{description}</p>
          </div>

          <form ref={formRef} noValidate onSubmit={handleSubmit} aria-busy={saving}>
            {step === 0 && (
              <div className="onboarding-fields">
                <div className="onboarding-field onboarding-field-full">
                  <label htmlFor="onboarding-name">{copy.fields.name}</label>
                  <input id="onboarding-name" name="name" type="text" autoComplete="given-name" required
                    value={draft.name} onChange={(event) => updateField('name', event.target.value)} placeholder={copy.namePlaceholder}
                    aria-invalid={Boolean(errors.name)} aria-describedby={errors.name ? 'onboarding-name-error' : undefined} />
                  {errors.name && <p className="onboarding-field-error" id="onboarding-name-error">{copy.fieldErrors.name}</p>}
                </div>
                <div className="onboarding-field">
                  <label htmlFor="onboarding-age">{copy.fields.age} <span>({copy.years})</span></label>
                  <input id="onboarding-age" name="age" type="number" inputMode="numeric" min="18" max="120" step="1" required
                    value={draft.age} onChange={(event) => updateField('age', event.target.value)} placeholder="25"
                    aria-invalid={Boolean(errors.age)} aria-describedby={errors.age ? 'onboarding-age-error' : undefined} />
                  {errors.age && <p className="onboarding-field-error" id="onboarding-age-error">{copy.fieldErrors.age}</p>}
                </div>
                <div className="onboarding-field">
                  <label htmlFor="onboarding-sex">{copy.fields.sex}</label>
                  <select id="onboarding-sex" name="sex" required value={draft.sex}
                    onChange={(event) => updateField('sex', event.target.value)}
                    aria-invalid={Boolean(errors.sex)} aria-describedby={errors.sex ? 'onboarding-sex-error' : undefined}>
                    <option value="" disabled>{copy.chooseOption}</option>
                    <option value="Masculino">{copy.sex.Masculino}</option>
                    <option value="Femenino">{copy.sex.Femenino}</option>
                  </select>
                  {errors.sex && <p className="onboarding-field-error" id="onboarding-sex-error">{copy.fieldErrors.sex}</p>}
                </div>
                <div className="onboarding-field">
                  <label htmlFor="onboarding-height">{copy.fields.height} <span>(cm)</span></label>
                  <input id="onboarding-height" name="height" type="number" inputMode="decimal" min="0" step="any" required
                    value={draft.height} onChange={(event) => updateField('height', event.target.value)} placeholder="175"
                    aria-invalid={Boolean(errors.height)} aria-describedby={errors.height ? 'onboarding-height-error' : undefined} />
                  {errors.height && <p className="onboarding-field-error" id="onboarding-height-error">{copy.fieldErrors.height}</p>}
                </div>
                <div className="onboarding-field">
                  <label htmlFor="onboarding-weight">{copy.fields.weight} <span>(kg)</span></label>
                  <input id="onboarding-weight" name="weight" type="number" inputMode="decimal" min="0" step="any" required
                    value={draft.weight} onChange={(event) => updateField('weight', event.target.value)} placeholder="70"
                    aria-invalid={Boolean(errors.weight)} aria-describedby={errors.weight ? 'onboarding-weight-error' : undefined} />
                  {errors.weight && <p className="onboarding-field-error" id="onboarding-weight-error">{copy.fieldErrors.weight}</p>}
                </div>
                {fieldOrder.some((field) => errors[field]) && (
                  <p className="onboarding-validation-summary onboarding-field-full" role="alert">{copy.validationSummary}</p>
                )}
              </div>
            )}

            {step === 1 && (
              <fieldset className="onboarding-preferences">
                <legend className="onboarding-sr-only">{copy.preferenceLabel}</legend>
                {preferences.map(({ value, icon: Icon }) => (
                  <label key={value} className={`onboarding-preference${preference === value ? ' is-selected' : ''}`}>
                    <input type="radio" name="registration-preference" value={value} checked={preference === value}
                      onChange={() => setPreference(value)} />
                    <span className="onboarding-option-icon"><Icon size={25} aria-hidden="true" /></span>
                    <span className="onboarding-option-copy"><strong>{copy.preferences[value].label}</strong><span>{copy.preferences[value].description}</span></span>
                    <span className="onboarding-radio-indicator" aria-hidden="true">{preference === value && <Check size={13} weight="bold" />}</span>
                  </label>
                ))}
              </fieldset>
            )}

            {step === 2 && (
              <ul className="onboarding-tools">
                <li><span className="onboarding-tool-icon"><Camera size={25} aria-hidden="true" /></span><div><h2>{copy.tools.photo}</h2><p>{toolCopy.photo}</p></div></li>
                <li><span className="onboarding-tool-icon"><Sparkle size={25} aria-hidden="true" /></span><div><h2>{copy.tools.ai}</h2><p>{toolCopy.ai}</p></div></li>
                <li><span className="onboarding-tool-icon"><ChatCircleDots size={25} aria-hidden="true" /></span><div><h2>{copy.tools.coach}</h2><p>{toolCopy.coach}</p></div></li>
              </ul>
            )}

            {step === 3 && (
              <div className="onboarding-ready-note">
                <CheckCircle size={22} aria-hidden="true" />
                <p>{copy.readyNote}</p>
              </div>
            )}

            <div className="onboarding-feedback">
              {requestError && <p className="onboarding-request-error" role="alert">{copy.saveError}</p>}
              <p role="status" aria-live="polite" className={busy || completed ? 'onboarding-status' : 'onboarding-sr-only'}>
                {saving ? copy.savingStatus : signingOut ? signOutCopy.pending : completed ? copy.completedStatus : ''}
              </p>
            </div>

            <div className="onboarding-navigation">
              {step > 0 && (
                <button type="button" className="onboarding-back" disabled={busy || completed}
                  onClick={() => { setRequestError(false); setStep((current) => current - 1); }}>
                  <ArrowLeft size={18} aria-hidden="true" /> {copy.back}
                </button>
              )}
              <button type="submit" className="onboarding-primary" disabled={busy || completed}>
                {saving ? <><Spinner size={20} className="onboarding-spinner" aria-hidden="true" /> {copy.saving}</> : completed ? <><Check size={20} aria-hidden="true" /> {copy.completed}</> : <>{step === 3 ? copy.finish : copy.next}<ArrowRight size={19} aria-hidden="true" /></>}
              </button>
            </div>
          </form>
        </section>
        <p className="onboarding-footer-note">{copy.footer}</p>
      </main>
    </div>
  );
}
