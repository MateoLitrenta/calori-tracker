import SegmentedControl from './SegmentedControl';
import CaloriGlassSelector from './CaloriGlassSelector';
import './FitnessProfile.css';
import { useState, useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import { useAppStore } from '../hooks/useAppStore';
import { useTheme } from './ThemeProvider';
import type { UserGoal, UserProfile, UserSex } from '../types';
import { Check, Camera, Trash, PencilSimple, LockKey, SignOut, Info, CaretDown, SlidersHorizontal, Target } from '@phosphor-icons/react';
import { supabase } from '../lib/supabase';
import { getMobileEnvironment, isNativePlatform } from '../lib/mobileEnvironment.ts';
import { AvatarPreparationError, prepareAvatar } from '../lib/avatar';
import { pickNativePhoto } from '../lib/nativePhoto.ts';
import { nativePhotoMessage } from '../i18n/nativePhoto.ts';
import UserAvatar from './UserAvatar';
import ViewSkeleton from './ViewSkeleton';
import ProfileAchievements from './ProfileAchievements';
import PersonalTargets from './PersonalTargets';
import RegistrationSummary from './RegistrationPreferences';
import MemoryPanel from './MemoryPanel';
import DiscardDraftDialog from './DiscardDraftDialog';
import SignOutButton from './SignOutButton';
import AccountDeletionControl from './AccountDeletionControl.tsx';
import toast from 'react-hot-toast';
import { ProfileWeight, SportsGoals } from './ProfileShortcuts';
import { targetsOn } from '../utils/personalTargets';
import { dailyEnergy } from '../utils/helpers';
import { civilDate } from '../utils/profileWeight';
import { access } from '../i18n/access.ts';
import { common } from '../i18n/common.ts';
import { formatDecimalInput, formatNumber, parseDecimalInput, translatePlural, type Language } from '../i18n/language.ts';
import LanguageSelector from '../i18n/LanguageSelector';
import { appearanceThemes, navigation } from '../i18n/navigation.ts';
import { useCommercialExperience } from '../lib/commercialExperience.ts';
import SubscriptionProfile from './SubscriptionProfile.tsx';
import { profileMessages } from '../i18n/profile.ts';

import './ProfileOverview.css';

const goalValues = ['Déficit', 'Mantenimiento', 'Superávit'] as const;

type Personal = Pick<UserProfile, 'name' | 'sex' | 'age' | 'weight' | 'height'>;
type MeasurementField = 'weight' | 'height';
type FieldError = 'name' | 'age' | MeasurementField;
type PasswordError = keyof typeof profileMessages.es.password.errors;
type LeaveGuard = (leave: () => void) => void;
type PhotoOperation = 'preparing' | 'saving' | 'removing';
type PhotoAction = 'choose' | 'save' | 'remove';

declare const __CALORI_PREVIEW_COMMIT__: string;

export default function ProfileView({ beforeLeave, language = 'es' }: { beforeLeave?: RefObject<LeaveGuard | null>; language?: Language }) {
  const { user, activeProfile, avatarRevision, updateProfile, updateAvatarPath, resetData, signOut, saveTargets, preferences, unsettledDates, coachConversations } = useAppStore();
  const { theme, setTheme } = useTheme();
  const beta = getMobileEnvironment()?.channel === 'beta';
  const commercial = useCommercialExperience();
  const { settings, shell, tabs } = navigation[language];
  const copy = profileMessages[language];
  const latestCopy = useRef(copy);
  const goalLabels = common[language].energyGoal;
  const goalOptions = goalValues.map(value => ({ value, label: goalLabels[value] }));
  const signOutCopy = access[language].signOut;
  const themeOptions = appearanceThemes.map(value => ({ value, label: common[language].theme.options[value] }));

  const [base, setBase] = useState<Personal | null>(null);
  const [changes, setChanges] = useState<Partial<Personal>>({});
  const [measurements, setMeasurements] = useState<Partial<Record<MeasurementField, string>>>({});
  const [invalidField, setInvalidField] = useState<FieldError | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const saveButton = useRef<HTMLButtonElement>(null);
  const saveLock = useRef(false);
  const mounted = useRef(true);
  const restoreEditFocus = useRef(false);
  const editButton = useRef<HTMLButtonElement>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  const preferenceGuard = useRef<LeaveGuard | null>(null);
  const [discard, setDiscard] = useState<(() => void) | null>(null);
  const isEditing = base !== null;
  const dirty = Object.keys(changes).length > 0 || (['height', 'weight'] as const).some(field =>
    measurements[field] !== undefined && parseDecimalInput(measurements[field]) !== base?.[field]);
  const currentGoal = goalValues.find(goal => goal === activeProfile?.goal);
  const [goalDraft, setGoalDraft] = useState<UserGoal | null>();
  const [savingGoal, setSavingGoal] = useState(false);
  const [goalError, setGoalError] = useState(false);
  const goalEditButton = useRef<HTMLButtonElement>(null);
  const goalForm = useRef<HTMLFormElement>(null);
  const goalSaveButton = useRef<HTMLButtonElement>(null);
  const restoreGoalFocus = useRef(false);
  const editingGoal = goalDraft !== undefined;
  const goalDirty = !!goalDraft && goalDraft !== currentGoal;
  const profileSaving = saving || savingGoal;
  const [resetError, setResetError] = useState(false);
  const resetLock = useRef(false);
  const [isResetting, setIsResetting] = useState(false);
  const [isResetConfirm, setIsResetConfirm] = useState(false);
  const resetTrigger = useRef<HTMLButtonElement>(null);
  const resetCancel = useRef<HTMLButtonElement>(null);
  const resetSubmit = useRef<HTMLButtonElement>(null);
  const restoreResetFocus = useRef(false);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const nativePhotoPicker = useRef<AbortController | null>(null);
  const photoActionsRef = useRef<HTMLDivElement>(null);
  const nextPhotoFocus = useRef<PhotoAction | null>(null);
  const [draftAvatar, setDraftAvatar] = useState<{ blob: Blob; url: string } | null>(null);
  const [photoOperation, setPhotoOperation] = useState<PhotoOperation | null>(null);
  const photoBusy = photoOperation !== null;
  const [showPasswordForm, setShowPasswordForm] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [repeatPassword, setRepeatPassword] = useState('');
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordError, setPasswordError] = useState<PasswordError | null>(null);
  const passwordTrigger = useRef<HTMLButtonElement>(null);
  const passwordInput = useRef<HTMLInputElement>(null);
  const repeatPasswordInput = useRef<HTMLInputElement>(null);
  const passwordSubmit = useRef<HTMLButtonElement>(null);
  const restorePasswordFocus = useRef(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [showEnergyInfo, setShowEnergyInfo] = useState(false);
  const goalBusy = profileSaving || photoBusy || passwordBusy || isResetting || isSigningOut;

  useEffect(() => () => {
    if (draftAvatar) URL.revokeObjectURL(draftAvatar.url);
  }, [draftAvatar]);

  useLayoutEffect(() => {
    latestCopy.current = copy;
  }, [copy]);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      nativePhotoPicker.current?.abort();
      nativePhotoPicker.current = null;
    };
  }, []);
  useLayoutEffect(() => {
    if (!beforeLeave) return;
    beforeLeave.current = leave => {
      const leaveProfile = () => {
        if (saveLock.current || photoBusy || passwordBusy || isResetting || isSigningOut) {
          toast.error(shell.pendingOperation);
        } else if (dirty || goalDirty || draftAvatar || newPassword || repeatPassword) {
          setDiscard(() => leave);
        } else leave();
      };
      if (preferenceGuard.current) preferenceGuard.current(leaveProfile);
      else leaveProfile();
    };
    return () => { beforeLeave.current = null; };
  }, [beforeLeave, dirty, goalDirty, draftAvatar, photoBusy, passwordBusy, isResetting, isSigningOut, newPassword, repeatPassword, shell.pendingOperation]);

  useLayoutEffect(() => {
    if (isEditing) nameInput.current?.focus({ preventScroll: true });
    else if (restoreEditFocus.current) {
      editButton.current?.focus({ preventScroll: true });
      restoreEditFocus.current = false;
    }
  }, [isEditing]);

  useLayoutEffect(() => {
    if (saveError && !saving && document.activeElement === document.body) {
      saveButton.current?.focus({ preventScroll: true });
    }
  }, [saveError, saving]);

  useLayoutEffect(() => {
    if (editingGoal) goalForm.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus({ preventScroll: true });
    else if (restoreGoalFocus.current) {
      goalEditButton.current?.focus({ preventScroll: true });
      restoreGoalFocus.current = false;
    }
  }, [editingGoal]);

  useLayoutEffect(() => {
    if (goalError && !savingGoal && document.activeElement === document.body) {
      goalSaveButton.current?.focus({ preventScroll: true });
    }
  }, [goalError, savingGoal]);

  useLayoutEffect(() => {
    const action = nextPhotoFocus.current;
    if (photoBusy || !action) return;
    nextPhotoFocus.current = null;
    const focused = document.activeElement;
    if (focused === document.body || focused === photoInputRef.current || photoActionsRef.current?.contains(focused)) {
      photoActionsRef.current?.querySelector<HTMLButtonElement>(`[data-photo-action="${action}"]`)?.focus({ preventScroll: true });
    }
  }, [draftAvatar, photoBusy]);

  useLayoutEffect(() => {
    if (showPasswordForm) passwordInput.current?.focus();
    else if (restorePasswordFocus.current) {
      passwordTrigger.current?.focus({ preventScroll: true });
      restorePasswordFocus.current = false;
    }
  }, [showPasswordForm]);

  useLayoutEffect(() => {
    if (passwordError === 'save' && !passwordBusy && document.activeElement === document.body) {
      passwordSubmit.current?.focus({ preventScroll: true });
    }
  }, [passwordError, passwordBusy]);

  useLayoutEffect(() => {
    if (isResetConfirm) resetCancel.current?.focus({ preventScroll: true });
    else if (restoreResetFocus.current) {
      if (resetTrigger.current?.closest('details')?.open) resetTrigger.current.focus({ preventScroll: true });
      restoreResetFocus.current = false;
    }
  }, [isResetConfirm]);

  useLayoutEffect(() => {
    if (resetError && !isResetting && document.activeElement === document.body) {
      resetSubmit.current?.focus({ preventScroll: true });
    }
  }, [resetError, isResetting]);

  if (!user || !activeProfile || activeProfile.user_id !== user.id) return <ViewSkeleton view="profile" language={language} />;
  const { name, sex, age, weight, height } = { ...(base ?? activeProfile), ...changes };
  if (sex == null || age == null || weight == null || height == null) return <ViewSkeleton view="profile" language={language} />;
  const en = language === 'en';
  const names = en ? { Déficit: 'Weight loss', Mantenimiento: 'Maintenance', Superávit: 'Weight gain' }
    : { Déficit: 'Pérdida de peso', Mantenimiento: 'Mantenimiento', Superávit: 'Aumento de peso' };
  const ready = activeProfile.targetHistory && (!activeProfile.targetStatus || activeProfile.targetStatus === 'ready');
  const today = civilDate(new Date());
  const manual = targetsOn(activeProfile.targetHistory, today).calories !== undefined;
  const supported = ready && dailyEnergy(activeProfile, activeProfile.records[today], today).target !== null;
  const override = ready && manual && !supported
    ? (en ? 'Review your manual calorie target.' : 'Revisá tu meta calórica manual.')
    : !supported ? (en ? 'Calorie target unavailable.' : 'Meta calórica no disponible.')
    : manual ? (en ? 'Your manual target overrides the automatic calculation.' : 'Tu meta manual reemplaza el cálculo automático.') : null;

  function change<K extends keyof Personal>(key: K, value: Personal[K]) {
    if (invalidField === key) setInvalidField(null);
    setChanges(previous => {
      const next = { ...previous, [key]: value };
      if (base?.[key] === value) delete next[key];
      return next;
    });
  }

  function changeMeasurement(field: MeasurementField, value: string) {
    if (invalidField === field) setInvalidField(null);
    setMeasurements(previous => ({ ...previous, [field]: value }));
  }

  const finishEdit = () => {
    setSaveError(false);
    setBase(null);
    setChanges({});
    setMeasurements({});
    setInvalidField(null);
    restoreEditFocus.current = true;
  };
  const cancelEdit = () => {
    if (dirty) setDiscard(() => finishEdit);
    else finishEdit();
  };

  const handleSave = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (saveLock.current || photoBusy) return;
    const nextWeight = measurements.weight === undefined ? weight : parseDecimalInput(measurements.weight);
    const nextHeight = measurements.height === undefined ? height : parseDecimalInput(measurements.height);
    const error: FieldError | null = !name ? 'name'
      : !Number.isInteger(age) || age < 18 || age > 120 ? 'age'
        : !Number.isFinite(nextWeight) || nextWeight < 20 || nextWeight > 300 ? 'weight'
          : !Number.isFinite(nextHeight) || nextHeight < 50 || nextHeight > 250 ? 'height' : null;
    setInvalidField(error);
    if (error) {
      e.currentTarget.querySelector<HTMLInputElement>(`input[name="${error}"]`)?.focus();
      return;
    }
    saveLock.current = true;
    setSaveError(false);
    setSaving(true);
    try {
      await updateProfile({ ...activeProfile, ...changes,
        ...(nextWeight !== base?.weight ? { weight: nextWeight } : {}),
        ...(nextHeight !== base?.height ? { height: nextHeight } : {}),
      });
      if (mounted.current) {
        finishEdit();
        toast.success(latestCopy.current.personal.saved);
      }
    } catch {
      if (mounted.current) setSaveError(true);
    } finally {
      saveLock.current = false;
      if (mounted.current) setSaving(false);
    }
  };

  const closeGoalEdit = () => {
    restoreGoalFocus.current = true;
    setGoalError(false);
    setGoalDraft(undefined);
  };

  const handleSaveGoal = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!goalDraft || !goalDirty || goalBusy || saveLock.current || resetLock.current) return;
    saveLock.current = true;
    setGoalError(false);
    setSavingGoal(true);
    try {
      await updateProfile({ ...activeProfile, goal: goalDraft });
      if (mounted.current) {
        closeGoalEdit();
        toast.success(latestCopy.current.energy.saved);
      }
    } catch {
      if (mounted.current) setGoalError(true);
    } finally {
      saveLock.current = false;
      if (mounted.current) setSavingGoal(false);
    }
  };

  const handleReset = async () => {
    if (resetLock.current || saveLock.current) return;
    resetLock.current = true;
    setResetError(false);
    setIsResetting(true);
    try {
      await resetData();
      if (mounted.current) {
        setIsResetConfirm(false);
        toast.success(latestCopy.current.data.deleted);
      }
    } catch {
      if (mounted.current) setResetError(true);
    } finally {
      resetLock.current = false;
      if (mounted.current) setIsResetting(false);
    }
  };

  const preparePhotoDraft = async (file: File, signal?: AbortSignal) => {
    try {
      const blob = await prepareAvatar(file);
      if (!mounted.current || signal?.aborted) return;
      nextPhotoFocus.current = 'save';
      setDraftAvatar({ blob, url: URL.createObjectURL(blob) });
    } catch (error) {
      if (!mounted.current || signal?.aborted) return;
      const { preparationErrors, genericPreparationError } = latestCopy.current.photo;
      toast.error(error instanceof AvatarPreparationError ? preparationErrors[error.code] : genericPreparationError);
    }
  };

  const handlePhotoSelected = async (file?: File) => {
    if (!file || photoBusy || saveLock.current) return;
    nextPhotoFocus.current = 'choose';
    setPhotoOperation('preparing');
    try { await preparePhotoDraft(file); }
    finally { if (mounted.current) setPhotoOperation(null); }
  };

  const choosePhoto = async () => {
    if (photoBusy || saveLock.current || nativePhotoPicker.current) return;
    if (!isNativePlatform()) { photoInputRef.current?.click(); return; }
    const request = new AbortController();
    nativePhotoPicker.current = request;
    nextPhotoFocus.current = 'choose';
    setPhotoOperation('preparing');
    try {
      const result = await pickNativePhoto('gallery', request.signal);
      if (request.signal.aborted) return;
      if (result.status === 'selected') await preparePhotoDraft(result.file, request.signal);
      else if (result.status !== 'cancelled') toast.error(nativePhotoMessage(language, 'gallery', result.status));
    } finally {
      if (nativePhotoPicker.current === request) {
        nativePhotoPicker.current = null;
        setPhotoOperation(null);
      }
    }
  };

  const handleSavePhoto = async () => {
    if (!draftAvatar || photoBusy || saveLock.current) return;
    nextPhotoFocus.current = 'save';
    setPhotoOperation('saving');
    const previousPath = activeProfile.avatar_path;
    const path = `${user.id}/profile.${draftAvatar.blob.type === 'image/webp' ? 'webp' : 'jpg'}`;
    try {
      const { error } = await supabase.storage.from('avatars').upload(path, draftAvatar.blob, {
        upsert: true, contentType: draftAvatar.blob.type, cacheControl: '0'
      });
      if (error) throw error;
      await updateAvatarPath(path);
      nextPhotoFocus.current = 'choose';
      setDraftAvatar(null);
      if (previousPath && previousPath !== path) {
        const { error: cleanupError } = await supabase.storage.from('avatars').remove([previousPath]);
        if (cleanupError) toast.error(latestCopy.current.photo.oldPhotoCleanupFailed);
      }
      toast.success(latestCopy.current.photo.saved);
    } catch {
      toast.error(latestCopy.current.photo.saveFailed);
    } finally {
      setPhotoOperation(null);
    }
  };

  const handleRemovePhoto = async () => {
    const previousPath = activeProfile.avatar_path;
    if (!previousPath || photoBusy || saveLock.current) return;
    nextPhotoFocus.current = 'remove';
    setPhotoOperation('removing');
    try {
      await updateAvatarPath(null);
      const { error } = await supabase.storage.from('avatars').remove([previousPath]);
      if (error) {
        await updateAvatarPath(previousPath);
        throw error;
      }
      nextPhotoFocus.current = 'choose';
      toast.success(latestCopy.current.photo.removed);
    } catch {
      toast.error(latestCopy.current.photo.removalFailed);
    } finally {
      setPhotoOperation(null);
    }
  };

  const closePasswordForm = () => {
    setNewPassword('');
    setRepeatPassword('');
    setPasswordError(null);
    setShowPasswordForm(false);
  };

  const handlePasswordChange = async (event: React.FormEvent) => {
    event.preventDefault();
    if (passwordBusy) return;
    if (newPassword.trim().length === 0 || newPassword.length < 8) {
      setPasswordError('length');
      passwordInput.current?.focus();
      return;
    }
    if (newPassword !== repeatPassword) {
      setPasswordError('mismatch');
      repeatPasswordInput.current?.focus();
      return;
    }
    setPasswordError(null);
    setPasswordBusy(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
      closePasswordForm();
      toast.success(latestCopy.current.password.saved);
    } catch {
      setPasswordError('save');
    } finally {
      setPasswordBusy(false);
    }
  };

  return (
    <div data-editing={isEditing} className="profile-view">
      <h1 className="screen-title profile-page-title">{tabs.profile}</h1>

      <section className="profile-panel profile-personal-panel" aria-labelledby="profile-name">
        <div className="profile-identity" data-long-name={activeProfile.name.length > 20}>
          <div className="profile-avatar-frame" data-preview={!!draftAvatar}>
            {draftAvatar ? (
              <img src={draftAvatar.url} alt={copy.photo.previewAlt} className="profile-avatar" />
            ) : (
              <UserAvatar userId={user.id} path={activeProfile.avatar_path} revision={avatarRevision} size={88} className="profile-avatar" language={language} />
            )}
          </div>
          <div className="profile-identity-copy">
            <h2 id="profile-name">{activeProfile.name}</h2>
            {!isEditing && <p className="profile-muted">{formatNumber(language, age)} {translatePlural(language, age, copy.personal.years)} · {formatNumber(language, height)} cm</p>}
            {draftAvatar && <p className="profile-muted profile-photo-state" role="status">{copy.photo.previewState}</p>}
            <input ref={photoInputRef} type="file" accept="image/jpeg,image/png,image/webp" hidden
              aria-label={copy.photo.choose} onChange={event => {
                const file = event.target.files?.[0];
                event.target.value = '';
                void handlePhotoSelected(file);
              }} />
          </div>
          <div ref={photoActionsRef} className="profile-actions profile-photo-actions">
            {!isEditing && (
              <button type="button" ref={editButton} disabled={isResetting || savingGoal} onClick={() => setBase({ name, sex, age, weight, height })}
                className="profile-button profile-button-primary">
                <PencilSimple size={16} aria-hidden="true" /> {copy.personal.edit}
              </button>
            )}
            {!draftAvatar ? (
              <button type="button" disabled={photoBusy || profileSaving} onClick={() => void choosePhoto()}
                data-photo-action="choose" aria-busy={photoOperation === 'preparing'}
                className="profile-button profile-button-photo">
                <Camera size={17} aria-hidden="true" />{photoOperation === 'preparing' ? copy.photo.preparing : copy.photo.change}
              </button>
            ) : (
              <>
                <button type="button" disabled={photoBusy || profileSaving} onClick={handleSavePhoto}
                  data-photo-action="save" aria-busy={photoOperation === 'saving'}
                  className="profile-button profile-button-primary">
                  {photoBusy ? copy.saving : copy.photo.save}
                </button>
                <button type="button" disabled={photoBusy || profileSaving} onClick={() => {
                  nextPhotoFocus.current = 'choose';
                  setDraftAvatar(null);
                }}
                  className="profile-button profile-button-neutral">{copy.photo.cancel}</button>
              </>
            )}
            {!draftAvatar && (activeProfile.avatar_path || photoOperation === 'removing') && (
              <button type="button" disabled={photoBusy || profileSaving} onClick={handleRemovePhoto}
                data-photo-action="remove" aria-busy={photoOperation === 'removing'}
                className="profile-button profile-button-photo-delete">
                {photoOperation === 'removing' ? copy.photo.removing : copy.photo.remove}
              </button>
            )}
          </div>
        </div>

        {!isEditing ? (
          <ProfileWeight profile={activeProfile} language={language} disabled={goalBusy} />
        ) : (
          <form onSubmit={handleSave} noValidate className="profile-form profile-personal">
            <h3 className="profile-subheading">{copy.personal.editTitle}</h3>
            <fieldset disabled={profileSaving} className="profile-field-grid">
              <label className="profile-field sm:col-span-2">{copy.personal.name}
                <input ref={nameInput} name="name" required type="text" value={name} onChange={e => change('name', e.target.value)}
                  aria-invalid={invalidField === 'name' || undefined} aria-describedby={invalidField === 'name' ? 'profile-field-error' : undefined} />
              </label>
              <label className="profile-field">{copy.personal.sex}
                <select value={sex} onChange={e => change('sex', e.target.value as UserSex)}>
                  <option value="Masculino">{copy.personal.sexLabels.Masculino}</option>
                  <option value="Femenino">{copy.personal.sexLabels.Femenino}</option>
                </select>
              </label>
              <label className="profile-field">{copy.personal.age}
                <input name="age" required type="number" min="18" max="120" value={age} onChange={e => change('age', Number(e.target.value))}
                  aria-invalid={invalidField === 'age' || undefined} aria-describedby={invalidField === 'age' ? 'profile-field-error' : undefined} />
              </label>
              <div className="profile-weight-field">
                <label className="profile-field">{copy.personal.weight.baseField}
                  <input name="weight" required type="text" inputMode="decimal"
                    aria-invalid={invalidField === 'weight' || undefined}
                    aria-describedby={invalidField === 'weight' ? 'profile-weight-help profile-field-error' : 'profile-weight-help'}
                    value={measurements.weight ?? formatDecimalInput(language, weight)} onChange={e => changeMeasurement('weight', e.target.value)} />
                </label>
                <p id="profile-weight-help" className="profile-muted profile-weight-note">{copy.personal.weight.help}</p>
              </div>
              <label className="profile-field">{copy.personal.height} (cm)
                <input name="height" required type="text" inputMode="decimal"
                  aria-invalid={invalidField === 'height' || undefined} aria-describedby={invalidField === 'height' ? 'profile-field-error' : undefined}
                  value={measurements.height ?? formatDecimalInput(language, height)} onChange={e => changeMeasurement('height', e.target.value)} />
              </label>
            </fieldset>
            {invalidField && <p id="profile-field-error" role="alert" className="profile-save-error">{copy.personal.invalid[invalidField]}</p>}
            {saveError && <p role="alert" className="profile-save-error">{copy.personal.saveFailed}</p>}
            <div className="profile-actions profile-form-actions">
              <button type="button" disabled={profileSaving} onClick={cancelEdit} className="profile-button profile-button-neutral">{copy.cancel}</button>
              <button ref={saveButton} type="submit" disabled={profileSaving || photoBusy} aria-busy={saving} className="profile-button profile-button-primary">
                <Check size={18} aria-hidden="true" /> {saving ? copy.saving : copy.save}
              </button>
            </div>
          </form>
        )}
      </section>

      <section className="profile-panel profile-objectives" aria-labelledby="profile-main-goal-heading">
        <h2 id="profile-main-goal-heading" className="profile-section-title"><Target size={22} aria-hidden="true" />{en ? 'My goals' : 'Mis objetivos'}</h2>
        <div className="profile-main-goal" data-editing={editingGoal}>
          <h3 className="profile-section-title">{copy.energy.goalControl}</h3>
          {goalDraft === undefined ? (
            <>
              <div className="profile-main-goal-summary">
                <strong className="profile-main-goal-value">{currentGoal ? names[currentGoal] : copy.energy.goalMissing}</strong>
                {override && <p className="profile-muted">{override}</p>}
              </div>
              <button type="button" ref={goalEditButton} className="profile-button profile-button-neutral profile-main-goal-action"
                disabled={goalBusy} aria-label={copy.energy.editGoal} onClick={() => setGoalDraft(currentGoal ?? null)}>
                <PencilSimple size={16} aria-hidden="true" /> {copy.energy.edit}
              </button>
            </>
          ) : (
            <form ref={goalForm} className="profile-main-goal-editor" onSubmit={handleSaveGoal}>
              <fieldset disabled={goalBusy}>
                <SegmentedControl<UserGoal> className="profile-main-goal-control segmented-control--glass" label={copy.energy.goalControl}
                  options={goalOptions} value={goalDraft} onChange={value => {
                    if (saveLock.current) return;
                    setGoalError(false);
                    setGoalDraft(value);
                  }} />
              </fieldset>
              <div className="profile-main-goal-summary">
                {goalDraft && <p className="profile-muted">{names[goalDraft]}{!override && ` · ${copy.energy.descriptions[goalDraft]}`}</p>}
                <p className="profile-muted">{override ?? copy.energy.adjustment}</p>
              </div>
              {goalError && <p role="alert" className="profile-save-error">{copy.energy.saveFailed}</p>}
              <div className="profile-actions profile-form-actions">
                <button type="button" className="profile-button profile-button-neutral" disabled={savingGoal} onClick={closeGoalEdit}>{copy.cancel}</button>
                <button ref={goalSaveButton} type="submit" disabled={!goalDirty || goalBusy} aria-busy={savingGoal}
                  className="profile-button profile-button-primary">
                  <Check size={18} aria-hidden="true" /> {savingGoal ? copy.saving : copy.save}
                </button>
              </div>
            </form>
          )}
        </div>
        <PersonalTargets overview key={'targets-' + user.id} profile={activeProfile} language={language} save={saveTargets} />
        <SportsGoals profile={activeProfile} language={language} />
        <div className="profile-energy">
          <button type="button" className="profile-info-toggle" aria-expanded={showEnergyInfo} aria-controls="profile-energy-details"
            onClick={() => setShowEnergyInfo(value => !value)}>
            <Info size={20} aria-hidden="true" />
            <span>{copy.energy.explanationTitle}</span>
            <CaretDown size={18} aria-hidden="true" />
          </button>
          {showEnergyInfo && (
            <div id="profile-energy-details" className="profile-energy-details profile-muted">
              <p>{copy.energy.weightMethod}</p>
              <p>{copy.energy.expenditureFormula}</p>
              <p>{copy.energy.overlap}</p>
            </div>
          )}
        </div>
      </section>

      <RegistrationSummary key={user.id} resource={preferences} language={language} beforeLeave={preferenceGuard} />
      <MemoryPanel key={'memory-' + user.id} owner={user.id} language={language} />
      <ProfileAchievements key={user.id} userId={user.id} language={language} />

      {commercial && <SubscriptionProfile resource={commercial.resource} userId={user.id} language={language} onOpenPlans={commercial.openPlans} />}

      <details className="profile-panel profile-disclosure" aria-labelledby="profile-information-heading">
        <summary id="profile-information-heading" className="profile-section-title"><SlidersHorizontal size={20} aria-hidden="true" />
          {en ? 'Appearance and language' : 'Apariencia e idioma'}<CaretDown aria-hidden="true" size={18} />
        </summary>
        <div className="profile-information">
          <div className="profile-appearance-row">
            <p className="profile-muted profile-appearance-copy">{settings.appearanceHint}</p>
            <CaloriGlassSelector className="profile-theme-control" label={settings.appearance} options={themeOptions}
              value={theme} onChange={setTheme} />
          </div>
          <div className="profile-language-row">
            <h3 className="profile-subheading">{settings.language}</h3>
            <LanguageSelector showPreference />
          </div>
        </div>
      </details>
      <details className="profile-panel profile-disclosure">
        <summary className="profile-section-title"><LockKey size={20} aria-hidden="true" />
          {copy.security.title}<CaretDown aria-hidden="true" size={18} />
        </summary>
        <div className="profile-account-panel">
          <div className="profile-setting-row">
            <div className="min-w-0"><p className="profile-label">{copy.security.email}</p><p className="profile-setting-value profile-email">{user.email}</p></div>
          </div>
          <div className="profile-setting-row profile-password-row">
            {!showPasswordForm ? (
              <>
                <p className="profile-label">{copy.password.title}</p>
                <button ref={passwordTrigger} type="button" aria-label={copy.password.changeLabel} disabled={savingGoal} onClick={() => {
                  restorePasswordFocus.current = true;
                  setShowPasswordForm(true);
                }}
                  className="profile-button profile-button-neutral">{copy.password.change}</button>
              </>
            ) : (
              <form onSubmit={handlePasswordChange} noValidate className="profile-form w-full">
                <fieldset disabled={passwordBusy} className="profile-field-grid">
                  <label className="profile-field">{copy.password.newPassword}
                    <input ref={passwordInput} type="password" autoComplete="new-password" required minLength={8} value={newPassword}
                      aria-invalid={passwordError === 'length' || undefined}
                      aria-describedby={passwordError === 'length' ? 'profile-password-error' : undefined}
                      onChange={event => { setPasswordError(null); setNewPassword(event.target.value); }} />
                  </label>
                  <label className="profile-field">{copy.password.repeatPassword}
                    <input ref={repeatPasswordInput} type="password" autoComplete="new-password" required minLength={8} value={repeatPassword}
                      aria-invalid={passwordError === 'mismatch' || undefined}
                      aria-describedby={passwordError === 'mismatch' ? 'profile-password-error' : undefined}
                      onChange={event => { setPasswordError(null); setRepeatPassword(event.target.value); }} />
                  </label>
                </fieldset>
                {passwordError && <p id="profile-password-error" role="alert" className="profile-save-error">{copy.password.errors[passwordError]}</p>}
                <div className="profile-actions profile-form-actions">
                  <button type="button" disabled={passwordBusy} onClick={closePasswordForm}
                    className="profile-button profile-button-neutral">{copy.cancel}</button>
                  <button ref={passwordSubmit} type="submit" disabled={passwordBusy || savingGoal} aria-busy={passwordBusy}
                    className="profile-button profile-button-primary">
                    {passwordBusy ? copy.saving : copy.password.save}
                  </button>
                </div>
              </form>
            )}
          </div>
          <p className="profile-muted">{beta
            ? (language === 'en' ? 'Account deletion is unavailable in Calori Beta.' : 'La eliminación de cuentas todavía está desactivada en Calori Beta.')
            : (language === 'en' ? 'Deleting your daily logs does not delete your account. You can request full account deletion separately.' : 'Borrar tus registros diarios no elimina tu cuenta. Podés solicitar la eliminación completa por separado.')}</p>
          <AccountDeletionControl key={user.id} owner={user.id} language={language}
            disabled={isEditing || editingGoal || !!draftAvatar || showPasswordForm || goalBusy} />
          <SignOutButton key={user.id} signOut={signOut} onPendingChange={setIsSigningOut} language={language}
            disabled={profileSaving || photoBusy || passwordBusy || isResetting}
            hasDraft={!!(dirty || goalDirty || draftAvatar || newPassword || repeatPassword || unsettledDates?.length || coachConversations?.hasDraft?.())}
            className="profile-button profile-button-neutral profile-signout">
            <SignOut size={20} aria-hidden="true" />
            {isSigningOut ? signOutCopy.pending : signOutCopy.action}
          </SignOutButton>
        </div>
      </details>

      {!isEditing && (
        <details className="profile-panel profile-management" onToggle={event => { if (!event.currentTarget.open) setIsResetConfirm(false); }}>
          <summary className="profile-section-title" onClick={event => { if (isResetting) event.preventDefault(); }}><Trash size={18} aria-hidden="true" /> {copy.data.title} <CaretDown size={18} aria-hidden="true" /></summary>
          <p>{copy.data.explanation}</p>
          {!isResetConfirm ? (
            <button ref={resetTrigger} disabled={savingGoal} onClick={() => {
              restoreResetFocus.current = true;
              setResetError(false);
              setIsResetConfirm(true);
            }} type="button" className="profile-button profile-button-danger">
              {copy.data.action}
            </button>
          ) : (
            <div className="profile-reset-confirm" role="group" aria-labelledby="profile-reset-heading">
              <p id="profile-reset-heading"><strong>{copy.data.confirm}</strong></p>
              {resetError && <p role="alert" className="profile-reset-error">{copy.data.deleteFailed}</p>}
              <div className="profile-actions">
                <button ref={resetCancel} disabled={isResetting} onClick={() => setIsResetConfirm(false)}
                  type="button" className="profile-button profile-button-neutral">{copy.cancel}</button>
                <button ref={resetSubmit} disabled={isResetting || savingGoal} aria-busy={isResetting} onClick={handleReset}
                  type="button" className="profile-button profile-button-danger">
                  {isResetting ? copy.data.deleting : copy.data.delete}
                </button>
              </div>
            </div>
          )}
        </details>
      )}

      {typeof __CALORI_PREVIEW_COMMIT__ !== 'undefined' && __CALORI_PREVIEW_COMMIT__ && (
        <details className="profile-muted profile-diagnostics">
          <summary>{copy.diagnostics.title} · <code>{__CALORI_PREVIEW_COMMIT__.slice(0, 8)}</code></summary>
          {document.documentElement.dataset.keyboardDiagnostics === 'active'
            ? <><button type="button" onClick={() => window.dispatchEvent(new Event('calori-export-geometry'))}>{copy.diagnostics.download}</button> · <a href="?">{copy.diagnostics.stop}</a></>
            : <a href="?diagnostico=teclado">{copy.diagnostics.enable}</a>}
        </details>
      )}

      {discard && <DiscardDraftDialog language={language} onKeep={() => setDiscard(null)} onDiscard={() => { setDiscard(null); discard(); }} />}

    </div>
  );
}
