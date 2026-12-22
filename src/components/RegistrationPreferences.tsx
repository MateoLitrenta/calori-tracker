import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { Barbell, Bell, CaretDown, CaretRight, ChatCircleDots, Check, ForkKnife, Heart, Steps } from '@phosphor-icons/react';
import toast from 'react-hot-toast';
import type { Language } from '../i18n/language.ts';
import { registrationCopy } from '../i18n/registration.ts';
import { choices } from '../lib/onbDraft.ts';
import { categoryUnchanged, categoryValue, editBase, fields, samePreferences, type Category, type PreferenceResource, type Preferences } from '../lib/personalPreferences.ts';
import ConfirmationDialog from './ConfirmationDialog';
import DiscardDraftDialog from './DiscardDraftDialog';
import EntryFormShell from './EntryFormShell';
import './RegistrationPreferences.css';

const savedNotice = 'profile-preferences-saved';

type Props = {
  language: Language;
  resource: PreferenceResource;
  beforeLeave: RefObject<((leave: () => void) => void) | null>;
};

const sections = [
  { key: 'food', icon: ForkKnife },
  { key: 'training', icon: Barbell },
  { key: 'pace', icon: Steps },
  { key: 'coach', icon: ChatCircleDots },
  { key: 'reminders', icon: Bell },
] as const;
type Section = typeof sections[number];
type Field = typeof fields[Category][number];

function preferenceCopy(language: Language) {
  const { t, labels } = registrationCopy(language === 'en');
  const names: Record<Category, string> = {
    food: t('Alimentación', 'Diet'),
    training: t('Entrenamiento', 'Training'),
    pace: t('Ritmo y dificultades', 'Pace and challenges'),
    coach: t('Apoyo del Coach', 'Coach support'),
    reminders: t('Recordatorios', 'Reminders'),
  };
  const questions: Record<Field, string> = {
    diet: t('Tipo de alimentación', 'Diet type'),
    extras: t('Preferencias alimentarias', 'Food preferences'),
    frequency: t('Frecuencia semanal', 'Weekly frequency'),
    sports: t('Deportes y actividades', 'Sports and activities'),
    pace: t('Ritmo preferido', 'Preferred pace'),
    barriers: t('Dificultades personales', 'Personal challenges'),
    coach: t('¿En qué querés que te ayude?', 'What would you like help with?'),
    reminders: t('¿Te interesan los recordatorios?', 'Interested in reminders?'),
  };
  const hints: Record<Category, string> = {
    food: t('Estas preferencias no cambian tus metas nutricionales.', 'These preferences do not change your nutrition targets.'),
    training: t('Esta selección no registra entrenamientos ni modifica tu gasto energético.',
      'These choices do not log workouts or change your energy expenditure.'),
    pace: t('El ritmo sirve para organizarte. Tus objetivos se mantienen.', 'Choose a pace that suits you. Your goals stay the same.'),
    coach: t('Tus prioridades ordenan las sugerencias disponibles en tu plan.', 'Your priorities help sort the suggestions available on your plan.'),
    reminders: t('Esta selección no activa las notificaciones.', 'This choice does not turn on notifications.'),
  };

  function options(field: Field) {
    if (field === 'reminders') return [
      { value: true, label: t('Me interesan', 'Interested') },
      { value: false, label: t('Por ahora no', 'Not right now') },
    ];
    return choices[field].map((value, index) => ({ value, label: labels[field][index] }))
      .filter(option => field !== 'sports' || option.value !== 'none');
  }
  function describe(category: Category, values: Preferences) {
    return fields[category].flatMap(field => options(field)
      .filter(item => selected(values, field, item.value)).map(item => item.label)).join(' · ');
  }
  return { t, names, hints, questions, options, describe };
}

function selected(values: Preferences, field: Field, value: boolean | string) {
  const current = values[field];
  return Array.isArray(current) ? typeof value === 'string' && current.includes(value) : current === value;
}

function multiple(field: Field) {
  return field === 'extras' || field === 'sports' || field === 'barriers' || field === 'coach';
}

function toggle(values: Preferences, field: Field, value: string | boolean): Preferences {
  const updated = { ...values };
  if (multiple(field) && typeof value === 'string') {
    const old = values[field] ?? [];
    const next = old.includes(value) ? old.filter(item => item !== value) : [...old, value];
    if (next.length) updated[field] = next;
    else delete updated[field];
  } else if (values[field] === value) delete updated[field];
  else return { ...values, [field]: value };
  return updated;
}

function PreferenceEditor({ language, resource, beforeLeave, section, opener, close }: Props & {
  section: Section; opener: RefObject<HTMLButtonElement | null>; close: () => void;
}) {
  const { names, hints, questions, options, describe, t } = preferenceCopy(language);
  const category = section.key;
  const [base, setBase] = useState(() => editBase(category, resource));
  const [draft, setDraft] = useState(base.values);
  const [result, setResult] = useState<'saving' | 'checking' | 'conflict' | 'verified' | { pending: Preferences }>();
  const [discard, setDiscard] = useState<(() => void) | 'recover'>();
  const content = useRef<HTMLDivElement>(null);
  const busy = useRef(false);
  const mounted = useRef(false);
  // The server keeps the last confirmed sports separate from active answers.
  const value = categoryValue(category, draft);
  const pending = typeof result === 'object' ? result.pending : undefined;
  const verifyFirst = !!pending && !samePreferences(pending, value);
  const saving = result === 'saving' || result === 'checking';
  const conflict = (result === 'conflict' || result === 'verified') && !categoryUnchanged(base, resource);
  const dirty = !!pending || saving || conflict || !samePreferences(base.values, value);
  const canRestore = !!base.pausedSports?.length && draft.frequency !== 'none' && !draft.sports?.length;

  useLayoutEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  function guard(next: () => void) {
    if (busy.current) return;
    if (dirty) setDiscard(() => next);
    else next();
  }

  useImperativeHandle(beforeLeave, () => leave => guard(() => { close(); leave(); }));
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = true; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  function review(keepDraft: boolean) {
    const current = editBase(category, resource);
    setBase(current);
    if (!keepDraft) setDraft(current.values);
    setResult(undefined);
    if (content.current) content.current.scrollTop = 0;
    content.current?.focus();
  }

  async function submit(checkOnly: boolean) {
    if (!dirty || busy.current || conflict) return;
    busy.current = true;
    setResult(checkOnly ? 'checking' : 'saving');
    const uncertain = { pending: pending ?? value };
    try {
      const outcome = checkOnly ? await resource.verify(base) : await resource.save(category, value, base);
      if (!mounted.current) return;
      if (outcome === 'saved') {
        // A profile row can scroll under this passive notice before the next click.
        toast.success(t('Preferencias guardadas', 'Preferences saved'), {
          id: savedNotice, style: { pointerEvents: 'none' },
        });
        close();
        return;
      }
      if (typeof outcome === 'object') {
        setBase(outcome.verified);
        setResult('verified');
      } else setResult(outcome === 'error' ? uncertain : outcome);
    } catch {
      if (mounted.current) setResult(uncertain);
    } finally {
      busy.current = false;
      if (content.current) content.current.scrollTop = 0;
    }
  }

  function cancel() {
    guard(close);
  }

  return <EntryFormShell title={names[category]} language={language} fitness liquidGlass dailyEditor
    dismissOnBackdrop onClose={cancel} restoreFocusTo={opener}>
    <div className="entry-form preference-editor" aria-busy={saving}>
      <div className="preference-content" ref={content} tabIndex={-1}>
        {conflict && <div role="alert" className="preference-alert">
          <p>{t('Otra sesión cambió esta categoría. Abajo está tu borrador. Si lo revisás, elegí Guardar para reemplazar la versión actual.',
            'Another session changed this category. Your draft is below. After reviewing it, choose Save to replace the current version.')}</p>
          <p><strong>{t('Versión actual', 'Current version')}</strong>{' · '}
            {describe(category, resource.values) || t('Sin configurar', 'Not set')}</p>
          {category === 'training' && resource.pausedSports && <p>
            <strong>{t('Deportes en pausa', 'Paused sports')}</strong>{' · '}
            {describe('training', { sports: resource.pausedSports })}
          </p>}
          <button type="button" className="profile-button profile-button-neutral"
            onClick={() => review(true)}>
            {t('Revisar mi borrador', 'Review my draft')}
          </button>{' '}
          <button type="button" className="profile-button profile-button-neutral"
            onClick={() => setDiscard('recover')}>
            {t('Recuperar versión vigente', 'Load latest preferences')}
          </button>
        </div>}
        {result === 'conflict' && !conflict && <p role="status" className="preference-alert">
          {t('Hubo otros cambios. Conservamos tu borrador. Volvé a guardar.',
            'Other preferences changed. Your draft is still here. Please save again.')}
        </p>}
        {pending && <div className="preference-alert" role="alert">
          <p>{t('No pudimos confirmar el guardado.', 'We couldn’t confirm the save.')} {verifyFirst &&
            t('Verificá qué se guardó antes de aplicar tu borrador.', 'Check what was saved before applying your draft.')}</p>
          {!verifyFirst && <button type="button" className="profile-button profile-button-neutral"
            onClick={() => submit(true)}>{t('Consultar versión vigente', 'Check current version')}</button>}
        </div>}
        {result === 'verified' && !conflict && <div className="preference-alert" role="status">
          <p><strong>{t('Versión actual', 'Current version')}</strong>{' · '}
            {describe(category, base.values) || t('Sin configurar', 'Not set')}</p>
          <p>{dirty ? t('Revisá tu borrador y elegí Guardar para aplicarlo.', 'Review your draft and choose Save to apply it.')
            : t('Tu selección coincide con lo guardado.', 'Your selection matches what’s saved.')}</p>
        </div>}
        <p className="profile-muted">{hints[category]}</p>
        {fields[section.key].map(field => field === 'sports' && draft.frequency === 'none'
          ? <p className="profile-muted" key={field}>
            {base.values.sports?.length || base.pausedSports?.length
              ? t('Al retomar, vas a poder recuperar tus últimos deportes guardados.',
                'You can restore your last saved sports when you resume training.')
              : t('Podés elegir deportes cuando vuelvas a entrenar.', 'You can choose sports when you resume training.')}
          </p>
          : <fieldset key={field} disabled={saving || conflict}>
            <legend>{questions[field]}{multiple(field) && <span className="profile-muted">
              {t(' · Varias opciones', ' · Select any')}
            </span>}</legend>
            {field === 'sports' && canRestore && <button type="button" className="preference-clear"
              onClick={() => setDraft(current => ({ ...current, sports: base.pausedSports?.slice() }))}>
              {t('Recuperar mis deportes', 'Restore my sports')}
            </button>}
            <div className="preference-choices" data-field={field}>
              {options(field).map(({ label, value: option }) => <button key={String(option)} type="button"
                aria-pressed={selected(draft, field, option)}
                onClick={() => setDraft(current => toggle(current, field, option))}>
                <Check size={16} weight="bold" aria-hidden="true" />
                {label}
              </button>)}
            </div>
          </fieldset>)}
        <button className="preference-clear" type="button" disabled={saving || conflict || !Object.keys(value).length}
          onClick={() => setDraft({})}>{t('Limpiar selección', 'Clear selection')}</button>
      </div>
      <div className="entry-form-footer">
        <button className="entry-cancel" type="button" disabled={saving} onClick={cancel}>{t('Cancelar', 'Cancel')}</button>
        <button className="entry-save" type="button" disabled={!dirty || saving || conflict} onClick={() => submit(verifyFirst)}>
          {result === 'checking' ? t('Verificando…', 'Checking…') : saving ? t('Guardando…', 'Saving…')
            : verifyFirst ? t('Verificar', 'Check') : pending ? t('Reintentar', 'Retry') : t('Guardar', 'Save')}
        </button>
      </div>
    </div>
    {pending && typeof discard === 'function' ? <ConfirmationDialog kind="discard" context="home"
      title={t('¿Cerrar sin verificar?', 'Close without checking?')}
      description={t('El cambio pudo guardarse. Perdés el borrador.',
        'Your change may be saved. You’ll lose this draft.')}
      cancelLabel={t('Volver', 'Back')} confirmLabel={t('Cerrar', 'Close')}
      onCancel={() => setDiscard(undefined)} onConfirm={() => { void resource.reload(); discard(); }} />
      : discard && <DiscardDraftDialog context="home" language={language} onKeep={() => setDiscard(undefined)}
      onDiscard={() => {
        setDiscard(undefined);
        // A focus refresh may have completed while the confirmation was open.
        if (discard === 'recover') review(false);
        else discard();
      }} />}
  </EntryFormShell>;
}

export default function RegistrationSummary({ language, resource, beforeLeave }: Props) {
  const { names, describe, t } = preferenceCopy(language);
  const [setup, setSetup] = useState(false);
  const [editing, setEditing] = useState<Section>();
  const opener = useRef<HTMLButtonElement>(null);
  const first = useRef<HTMLButtonElement>(null);
  const empty = !setup && resource.revision === 0 && !Object.keys(resource.values).length;
  useLayoutEffect(() => {
    if (setup) first.current?.focus();
  }, [setup]);

  return <details className="profile-panel profile-disclosure">
    <summary className="profile-section-title min-h-11 cursor-pointer">
      <Heart size={20} aria-hidden="true" />{t('Mis preferencias', 'My preferences')}<CaretDown aria-hidden="true" size={18} />
    </summary>
    {resource.status === 'loading' && <p className="profile-muted" role="status">{t('Cargando preferencias…', 'Loading preferences…')}</p>}
    {resource.status === 'error' && <div className="preference-intro">
      <p className="profile-muted" role="alert">{t('No pudimos consultar tus preferencias.', 'We couldn’t load your preferences.')}</p>
      <button type="button" className="profile-button profile-button-neutral" onClick={() => void resource.reload()}>{t('Reintentar', 'Retry')}</button>
    </div>}
    {resource.status === 'ready' && (empty ? <div className="preference-intro">
      <p className="profile-muted">{t('Elegí qué querés contarle a CALORI sobre tus hábitos.', 'Choose what you’d like to tell CALORI about your habits.')}</p>
      <button type="button" className="profile-button profile-button-primary" onClick={() => setSetup(true)}>
        {t('Configurar preferencias', 'Set up preferences')}
      </button>
    </div> : <div className="preference-list">
      {sections.map((section, index) => {
        const summary = describe(section.key, resource.values);
        const title = names[section.key];
        const action = summary ? t('Editar', 'Edit') : t('Configurar', 'Set up');
        return <button type="button" className="preference-row" key={section.key} ref={index === 0 ? first : undefined}
          aria-haspopup="dialog" aria-label={action + ' ' + title} aria-describedby={'summary-' + section.key}
          onClick={event => {
            // Dismissal animates over the editor. Remove only our own notice before opening.
            toast.remove(savedNotice);
            opener.current = event.currentTarget;
            setEditing(section);
          }}>
          <section.icon aria-hidden="true" size={22} />
          <strong>{title}</strong>
          <span className="profile-muted" id={'summary-' + section.key}>{summary || t('Sin configurar', 'Not set')}</span>
          <span className="preference-action">{action}<CaretRight size={16} aria-hidden="true" /></span>
        </button>;
      })}
    </div>)}
    {editing && <PreferenceEditor language={language} resource={resource} beforeLeave={beforeLeave}
      section={editing} opener={opener} close={() => setEditing(undefined)} />}
  </details>;
}
