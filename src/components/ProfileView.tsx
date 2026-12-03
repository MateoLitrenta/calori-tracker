import SegmentedControl from './SegmentedControl';
import './FitnessProfile.css';
import { useState, useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import { useAppStore } from '../hooks/useAppStore';
import { useTheme } from './ThemeProvider';
import type { UserGoal, UserProfile, UserSex } from '../types';
import { Check, Camera, Trash, PencilSimple, LockKey, SignOut, Info, CaretDown, SlidersHorizontal, Target } from '@phosphor-icons/react';
import { supabase } from '../lib/supabase';
import { prepareAvatar } from '../lib/avatar';
import UserAvatar from './UserAvatar';
import ViewSkeleton from './ViewSkeleton';
import ProfileAchievements from './ProfileAchievements';
import DiscardDraftDialog from './DiscardDraftDialog';
import SignOutButton from './SignOutButton';
import toast from 'react-hot-toast';
import { parseISO } from 'date-fns';
import { latestWeightMeasurement } from '../utils/profileWeight';
import { access } from '../i18n/access.ts';
import { common } from '../i18n/common.ts';
import type { Language } from '../i18n/language.ts';
import LanguageSelector from '../i18n/LanguageSelector';
import { appearanceThemes, navigation } from '../i18n/navigation.ts';

const weightDateFormatter = new Intl.DateTimeFormat('es-AR', { dateStyle: 'long' });

const goalOptions = [
  { value: 'Déficit', label: 'Déficit' },
  { value: 'Mantenimiento', label: 'Mantenimiento' },
  { value: 'Superávit', label: 'Superávit' },
] as const;
const goalDescriptions: Record<UserGoal, string> = {
  Déficit: 'La ingesta recomendada queda por debajo de tu gasto estimado.',
  Mantenimiento: 'La ingesta recomendada coincide con tu gasto estimado.',
  Superávit: 'La ingesta recomendada queda por encima de tu gasto estimado.',
};

type Personal = Pick<UserProfile, 'name' | 'sex' | 'age' | 'weight' | 'height'>;
type LeaveGuard = (leave: () => void) => void;
type PhotoOperation = 'preparing' | 'saving' | 'removing';
type PhotoAction = 'choose' | 'save' | 'remove';
const passwordMessages = {
  length: 'La contraseña debe tener al menos 8 caracteres.',
  mismatch: 'Las contraseñas no coinciden.',
  save: 'No pudimos actualizar la contraseña. Intentá nuevamente.',
};

declare const __CALORI_PREVIEW_COMMIT__: string;

export default function ProfileView({ beforeLeave, language = 'es' }: { beforeLeave?: RefObject<LeaveGuard | null>; language?: Language }) {
  const { user, activeProfile, avatarRevision, updateProfile, updateAvatarPath, resetData, signOut } = useAppStore();
  const { theme, setTheme } = useTheme();
  const { settings, shell } = navigation[language];
  const signOutCopy = access[language].signOut;
  const themeOptions = appearanceThemes.map(value => ({ value, label: common[language].theme.options[value] }));

  const [base, setBase] = useState<Personal | null>(null);
  const [changes, setChanges] = useState<Partial<Personal>>({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const saveButton = useRef<HTMLButtonElement>(null);
  const saveLock = useRef(false);
  const mounted = useRef(true);
  const restoreEditFocus = useRef(false);
  const editButton = useRef<HTMLButtonElement>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  const [discard, setDiscard] = useState<(() => void) | null>(null);
  const isEditing = base !== null;
  const dirty = Object.keys(changes).length > 0;
  const [goalDraft, setGoalDraft] = useState<UserGoal | null>(null);
  const [savingGoal, setSavingGoal] = useState(false);
  const [goalError, setGoalError] = useState(false);
  const goalEditButton = useRef<HTMLButtonElement>(null);
  const goalForm = useRef<HTMLFormElement>(null);
  const goalSaveButton = useRef<HTMLButtonElement>(null);
  const restoreGoalFocus = useRef(false);
  const editingGoal = goalDraft !== null;
  const goalDirty = editingGoal && goalDraft !== activeProfile?.goal;
  const profileSaving = saving || savingGoal;
  const [resetError, setResetError] = useState('');
  const resetLock = useRef(false);
  const [isResetting, setIsResetting] = useState(false);
  const [isResetConfirm, setIsResetConfirm] = useState(false);
  const resetTrigger = useRef<HTMLButtonElement>(null);
  const resetCancel = useRef<HTMLButtonElement>(null);
  const resetSubmit = useRef<HTMLButtonElement>(null);
  const restoreResetFocus = useRef(false);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const photoActionsRef = useRef<HTMLDivElement>(null);
  const nextPhotoFocus = useRef<PhotoAction | null>(null);
  const [draftAvatar, setDraftAvatar] = useState<{ blob: Blob; url: string } | null>(null);
  const [photoOperation, setPhotoOperation] = useState<PhotoOperation | null>(null);
  const photoBusy = photoOperation !== null;
  const [showPasswordForm, setShowPasswordForm] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [repeatPassword, setRepeatPassword] = useState('');
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordError, setPasswordError] = useState<keyof typeof passwordMessages | null>(null);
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
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  useLayoutEffect(() => {
    if (!beforeLeave) return;
    beforeLeave.current = leave => {
      if (saveLock.current || photoBusy || passwordBusy || isResetting || isSigningOut) {
        toast.error(shell.pendingOperation);
      } else if (dirty || goalDirty || draftAvatar || newPassword || repeatPassword) {
        setDiscard(() => leave);
      } else leave();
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
  const measurement = isEditing ? undefined : latestWeightMeasurement(activeProfile.records);

  function change<K extends keyof Personal>(key: K, value: Personal[K]) {
    setChanges(previous => {
      const next = { ...previous, [key]: value };
      if (base?.[key] === value) delete next[key];
      return next;
    });
  }

  const finishEdit = () => {
    setSaveError(false);
    setBase(null);
    setChanges({});
    restoreEditFocus.current = true;
  };
  const cancelEdit = () => {
    if (dirty) setDiscard(() => finishEdit);
    else finishEdit();
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saveLock.current || photoBusy) return;
    saveLock.current = true;
    setSaving(true);
    try {
      await updateProfile({ ...activeProfile, ...changes });
      if (mounted.current) {
        finishEdit();
        toast.success('Datos personales guardados.');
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
    setGoalDraft(null);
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
        toast.success('Objetivo actualizado.');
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
    setIsResetting(true);
    setResetError('');
    try {
      await resetData();
      if (mounted.current) {
        setIsResetConfirm(false);
        toast.success('Registros eliminados');
      }
    } catch {
      if (mounted.current) setResetError('No se pudieron borrar los registros. Intentá nuevamente.');
    } finally {
      resetLock.current = false;
      if (mounted.current) setIsResetting(false);
    }
  };

  const handlePhotoSelected = async (file?: File) => {
    if (!file || photoBusy || saveLock.current) return;
    nextPhotoFocus.current = 'choose';
    setPhotoOperation('preparing');
    try {
      const blob = await prepareAvatar(file);
      nextPhotoFocus.current = 'save';
      setDraftAvatar({ blob, url: URL.createObjectURL(blob) });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No pudimos preparar la foto.');
    } finally {
      setPhotoOperation(null);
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
        if (cleanupError) toast.error('Foto guardada, pero no se pudo borrar la anterior.');
      }
      toast.success('Foto actualizada.');
    } catch {
      toast.error('No pudimos guardar la foto. Intentá nuevamente.');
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
      toast.success('Foto eliminada.');
    } catch {
      toast.error('No pudimos eliminar la foto. Intentá nuevamente.');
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
      toast.success('Contraseña actualizada.');
    } catch {
      setPasswordError('save');
    } finally {
      setPasswordBusy(false);
    }
  };

  return (
    <div data-editing={isEditing} className="profile-view">
      <h1 className="screen-title profile-page-title">Perfil</h1>

      <section className="profile-panel profile-personal-panel" aria-labelledby="profile-name">
        <div className="profile-identity">
          <div className="profile-avatar-frame" data-preview={!!draftAvatar}>
            {draftAvatar ? (
              <img src={draftAvatar.url} alt="Vista previa de la foto de perfil" className="profile-avatar" />
            ) : (
              <UserAvatar userId={user.id} path={activeProfile.avatar_path} revision={avatarRevision} size={88} className="profile-avatar" />
            )}
          </div>
          <div className="profile-identity-copy">
            <h2 id="profile-name">{activeProfile.name}</h2>
            {draftAvatar && <p className="profile-muted profile-photo-state" role="status">Vista previa de la foto</p>}
            <input ref={photoInputRef} type="file" accept="image/jpeg,image/png,image/webp" hidden
              aria-label="Elegir foto de perfil" onChange={event => {
                const file = event.target.files?.[0];
                event.target.value = '';
                void handlePhotoSelected(file);
              }} />
          </div>
          <div ref={photoActionsRef} className="profile-actions profile-photo-actions">
            {!draftAvatar ? (
              <button type="button" disabled={photoBusy || profileSaving} onClick={() => photoInputRef.current?.click()}
                data-photo-action="choose" aria-busy={photoOperation === 'preparing'}
                className="profile-button profile-button-photo">
                <Camera size={17} aria-hidden="true" />{photoOperation === 'preparing' ? 'Preparando…' : 'Cambiar foto'}
              </button>
            ) : (
              <>
                <button type="button" disabled={photoBusy || profileSaving} onClick={handleSavePhoto}
                  data-photo-action="save" aria-busy={photoOperation === 'saving'}
                  className="profile-button profile-button-primary">
                  {photoBusy ? 'Guardando…' : 'Guardar foto'}
                </button>
                <button type="button" disabled={photoBusy || profileSaving} onClick={() => {
                  nextPhotoFocus.current = 'choose';
                  setDraftAvatar(null);
                }}
                  className="profile-button profile-button-neutral">Cancelar foto</button>
              </>
            )}
            {!draftAvatar && (activeProfile.avatar_path || photoOperation === 'removing') && (
              <button type="button" disabled={photoBusy || profileSaving} onClick={handleRemovePhoto}
                data-photo-action="remove" aria-busy={photoOperation === 'removing'}
                className="profile-button profile-button-photo-delete">
                {photoOperation === 'removing' ? 'Eliminando…' : 'Eliminar foto'}
              </button>
            )}
          </div>
        </div>

        {!isEditing ? (
          <div className="profile-personal">
            <div className="profile-personal-heading">
              <h3 className="profile-subheading">Datos personales</h3>
              <button type="button" ref={editButton} disabled={isResetting || savingGoal} onClick={() => setBase({ name, sex, age, weight, height })}
                className="profile-button profile-button-primary">
                <PencilSimple size={16} aria-hidden="true" /> Editar perfil
              </button>
            </div>
            <dl className="profile-facts">
              <div className="profile-fact-weight">
                <dt>{measurement ? 'Peso actual registrado' : 'Peso base para estimaciones'}</dt>
                <dd>
                  <span className="profile-weight-value">{(measurement?.weight ?? weight).toLocaleString('es-AR')} <small>kg</small></span>
                  <span className="profile-muted profile-weight-note">
                    {measurement ? <>Medición del <time dateTime={measurement.dateStr}>{weightDateFormatter.format(parseISO(measurement.dateStr))}</time></>
                      : 'Todavía no hay mediciones registradas.'}
                  </span>
                </dd>
              </div>
              {measurement && <div className="profile-fact-base">
                <dt>Peso base para estimaciones</dt>
                <dd>{weight.toLocaleString('es-AR')} <small>kg</small></dd>
              </div>}
              <div><dt>Altura</dt><dd>{height} <span>cm</span></dd></div>
              <div><dt>Edad</dt><dd>{age} <span>años</span></dd></div>
              <div><dt>Sexo</dt><dd>{sex}</dd></div>
            </dl>
          </div>
        ) : (
          <form onSubmit={handleSave} className="profile-form profile-personal">
            <h3 className="profile-subheading">Editar datos personales</h3>
            <fieldset disabled={profileSaving} className="profile-field-grid">
              <label className="profile-field sm:col-span-2">Nombre
                <input ref={nameInput} required type="text" value={name} onChange={e => change('name', e.target.value)} />
              </label>
              <label className="profile-field">Sexo
                <select value={sex} onChange={e => change('sex', e.target.value as UserSex)}>
                  <option value="Masculino">Masculino</option>
                  <option value="Femenino">Femenino</option>
                </select>
              </label>
              <label className="profile-field">Edad
                <input required type="number" min="1" max="120" value={age} onChange={e => change('age', Number(e.target.value))} />
              </label>
              <div className="profile-weight-field">
                <label className="profile-field">Peso base para estimaciones (kg)
                  <input required type="number" min="20" max="300" aria-describedby="profile-weight-help" step="0.1" value={weight} onChange={e => change('weight', Number(e.target.value))} />
                </label>
                <p id="profile-weight-help" className="profile-muted profile-weight-note">Al guardar, se recalculan las estimaciones de los días anteriores a tu primera medición. Si todavía no registraste ninguna, el cambio aplica a todos los días.</p>
              </div>
              <label className="profile-field">Altura (cm)
                <input required type="number" min="50" max="250" value={height} onChange={e => change('height', Number(e.target.value))} />
              </label>
            </fieldset>
            {saveError && <p role="alert" className="profile-save-error">No se pudieron guardar los datos. Tu borrador se conserva. Volvé a intentar con Guardar cambios.</p>}
            <div className="profile-actions profile-form-actions">
              <button type="button" disabled={profileSaving} onClick={cancelEdit} className="profile-button profile-button-neutral">Cancelar</button>
              <button ref={saveButton} type="submit" disabled={profileSaving || photoBusy} aria-busy={saving} className="profile-button profile-button-primary">
                <Check size={18} aria-hidden="true" /> {saving ? 'Guardando…' : 'Guardar cambios'}
              </button>
            </div>
          </form>
        )}
        <div className="profile-energy">
          <button type="button" className="profile-info-toggle" aria-expanded={showEnergyInfo} aria-controls="profile-energy-details"
            onClick={() => setShowEnergyInfo(value => !value)}>
            <Info size={20} aria-hidden="true" />
            <span>Cómo calculamos tu gasto</span>
            <CaretDown size={18} aria-hidden="true" />
          </button>
          {showEnergyInfo && (
            <div id="profile-energy-details" className="profile-energy-details profile-muted">
              <p>Para cada fecha, calculamos tu gasto en reposo (TMB) con la última medición disponible hasta ese día. Antes de la primera medición usamos tu peso base.</p>
              <p>Gasto estimado = TMB + calorías de pasos + calorías de ejercicio registrados.</p>
              <p>Pasos y ejercicio pueden solaparse. Usamos los valores registrados sin correcciones.</p>
            </div>
          )}
        </div>
      </section>

      <section className="profile-panel profile-main-goal" aria-labelledby="profile-main-goal-heading" data-editing={editingGoal}>
        <h2 id="profile-main-goal-heading" className="profile-section-title"><Target size={22} aria-hidden="true" /> Mi objetivo</h2>
        {goalDraft === null ? (
          <>
            <div className="profile-main-goal-summary">
              <strong className="profile-main-goal-value">{activeProfile.goal}</strong>
              <p className="profile-muted">{goalDescriptions[activeProfile.goal]}</p>
            </div>
            <button type="button" ref={goalEditButton} className="profile-button profile-button-neutral profile-main-goal-action"
              disabled={goalBusy} aria-label="Editar objetivo energético" onClick={() => setGoalDraft(activeProfile.goal)}>
              <PencilSimple size={16} aria-hidden="true" /> Editar
            </button>
          </>
        ) : (
          <form ref={goalForm} className="profile-main-goal-editor" onSubmit={handleSaveGoal}>
            <fieldset disabled={goalBusy}>
              <SegmentedControl className="profile-main-goal-control segmented-control--glass" label="Objetivo energético"
                options={goalOptions} value={goalDraft} onChange={value => {
                  if (saveLock.current) return;
                  setGoalError(false);
                  setGoalDraft(value);
                }} />
            </fieldset>
            <div className="profile-main-goal-summary">
              <p className="profile-muted">{goalDescriptions[goalDraft]}</p>
              <p className="profile-muted">Al guardar, Calori ajusta tu recomendación energética a este objetivo.</p>
            </div>
            {goalError && <p role="alert" className="profile-save-error">No se pudo guardar el objetivo. Tu selección se conserva para que puedas reintentar.</p>}
            <div className="profile-actions profile-form-actions">
              <button type="button" className="profile-button profile-button-neutral" disabled={savingGoal} onClick={closeGoalEdit}>Cancelar</button>
              <button ref={goalSaveButton} type="submit" disabled={!goalDirty || goalBusy} aria-busy={savingGoal}
                className="profile-button profile-button-primary">
                <Check size={18} aria-hidden="true" /> {savingGoal ? 'Guardando…' : 'Guardar cambios'}
              </button>
            </div>
          </form>
        )}
      </section>

      <ProfileAchievements key={user.id} userId={user.id} />

      <section className="profile-panel profile-settings" aria-label={settings.title}>
        <div className="profile-settings-grid">
          <section className="profile-information" aria-labelledby="profile-information-heading">
            <h2 id="profile-information-heading" className="profile-section-title"><SlidersHorizontal size={20} aria-hidden="true" /> {settings.appearance}</h2>
            <div className="profile-appearance-row">
              <p className="profile-muted profile-appearance-copy">{settings.appearanceHint}</p>
              <SegmentedControl className="profile-theme-control segmented-control--glass" label={settings.appearance} options={themeOptions}
                value={theme} onChange={setTheme} />
            </div>
            <div className="profile-language-row">
              <h3 className="profile-subheading">{settings.language}</h3>
              <LanguageSelector />
            </div>
          </section>
          <section className="profile-account-panel" aria-labelledby="profile-account-heading">
            <h2 id="profile-account-heading" className="profile-section-title"><LockKey size={20} aria-hidden="true" /> Cuenta y seguridad</h2>
            <div className="profile-setting-row">
              <div className="min-w-0"><p className="profile-label">Correo electrónico</p><p className="profile-setting-value profile-email">{user.email}</p></div>
            </div>
            <div className="profile-setting-row profile-password-row">
              {!showPasswordForm ? (
                <>
                  <p className="profile-label">Contraseña</p>
                <button ref={passwordTrigger} type="button" aria-label="Cambiar contraseña" disabled={savingGoal} onClick={() => {
                    restorePasswordFocus.current = true;
                    setShowPasswordForm(true);
                  }}
                    className="profile-button profile-button-neutral">Cambiar</button>
                </>
              ) : (
                <form onSubmit={handlePasswordChange} className="profile-form w-full">
                  <fieldset disabled={passwordBusy} className="profile-field-grid">
                    <label className="profile-field">Nueva contraseña
                      <input ref={passwordInput} type="password" autoComplete="new-password" required minLength={8} value={newPassword}
                        aria-invalid={passwordError === 'length' || undefined}
                        aria-describedby={passwordError === 'length' ? 'profile-password-error' : undefined}
                        onChange={event => { setPasswordError(null); setNewPassword(event.target.value); }} />
                    </label>
                    <label className="profile-field">Repetir nueva contraseña
                      <input ref={repeatPasswordInput} type="password" autoComplete="new-password" required minLength={8} value={repeatPassword}
                        aria-invalid={passwordError === 'mismatch' || undefined}
                        aria-describedby={passwordError === 'mismatch' ? 'profile-password-error' : undefined}
                        onChange={event => { setPasswordError(null); setRepeatPassword(event.target.value); }} />
                    </label>
                  </fieldset>
                  {passwordError && <p id="profile-password-error" role="alert" className="profile-save-error">{passwordMessages[passwordError]}</p>}
                  <div className="profile-actions profile-form-actions">
                    <button type="button" disabled={passwordBusy} onClick={closePasswordForm}
                      className="profile-button profile-button-neutral">Cancelar</button>
                  <button ref={passwordSubmit} type="submit" disabled={passwordBusy || savingGoal} aria-busy={passwordBusy}
                      className="profile-button profile-button-primary">
                      {passwordBusy ? 'Guardando…' : 'Guardar contraseña'}
                    </button>
                  </div>
                </form>
              )}
            </div>
            <SignOutButton key={user.id} signOut={signOut} onPendingChange={setIsSigningOut} language={language}
              disabled={profileSaving || photoBusy || passwordBusy || isResetting}
              hasDraft={!!(dirty || goalDirty || draftAvatar || newPassword || repeatPassword)}
              className="profile-button profile-button-neutral profile-signout">
              <SignOut size={20} aria-hidden="true" />
              {isSigningOut ? signOutCopy.pending : signOutCopy.action}
            </SignOutButton>
          </section>
        </div>
      </section>

      {!isEditing && (
        <details className="profile-panel profile-management" onToggle={event => { if (!event.currentTarget.open) setIsResetConfirm(false); }}>
          <summary className="profile-section-title" onClick={event => { if (isResetting) event.preventDefault(); }}><Trash size={18} aria-hidden="true" /> Gestión de datos <CaretDown size={18} aria-hidden="true" /></summary>
          <p>Podés borrar de forma permanente las comidas, ejercicios, pasos, agua y mediciones de peso de todos los días de esta cuenta.</p>
          {!isResetConfirm ? (
            <button ref={resetTrigger} disabled={savingGoal} onClick={() => {
              restoreResetFocus.current = true;
              setResetError('');
              setIsResetConfirm(true);
            }} type="button" className="profile-button profile-button-danger">
              Borrar todos los registros
            </button>
          ) : (
            <div className="profile-reset-confirm" role="group" aria-labelledby="profile-reset-heading">
              <p id="profile-reset-heading"><strong>¿Borrar todos tus registros diarios?</strong></p>
              {resetError && <p role="alert" className="profile-reset-error">{resetError}</p>}
              <div className="profile-actions">
                <button ref={resetCancel} disabled={isResetting} onClick={() => setIsResetConfirm(false)}
                  type="button" className="profile-button profile-button-neutral">Cancelar</button>
              <button ref={resetSubmit} disabled={isResetting || savingGoal} aria-busy={isResetting} onClick={handleReset}
                  type="button" className="profile-button profile-button-danger">
                  {isResetting ? 'Borrando…' : 'Borrar registros'}
                </button>
              </div>
            </div>
          )}
        </details>
      )}

      {typeof __CALORI_PREVIEW_COMMIT__ !== 'undefined' && __CALORI_PREVIEW_COMMIT__ && (
        <details className="profile-muted profile-diagnostics">
          <summary>Versión de Preview · <code>{__CALORI_PREVIEW_COMMIT__.slice(0, 8)}</code></summary>
          {document.documentElement.dataset.keyboardDiagnostics === 'active'
            ? <><button type="button" onClick={() => window.dispatchEvent(new Event('calori-export-geometry'))}>Descargar geometría del teclado</button> · <a href="?">Finalizar diagnóstico</a></>
            : <a href="?diagnostico=teclado">Activar diagnóstico local del teclado</a>}
        </details>
      )}

      {discard && <DiscardDraftDialog language={language} onKeep={() => setDiscard(null)} onDiscard={() => { setDiscard(null); discard(); }} />}

    </div>
  );
}
