import React, { useState, useRef, useEffect, useLayoutEffect, useId, useMemo } from 'react';
import { ForkKnife, Barbell, Drop, Trash, Check, PencilSimple, Scales, Sneaker, CaretRight, Sparkle, Barcode, X } from '@phosphor-icons/react';
import toast from 'react-hot-toast';
import { format } from 'date-fns';
import { energyBalanceLabel } from '../i18n/energy.ts';
import { targetsOn } from '../utils/personalTargets.ts';
import { dailyEnergy } from '../utils/helpers';
import { formatHomeDate, formatHomeTime, home } from '../i18n/home.ts';
import { formatDecimalInput, formatNumber, interpolate, languageTags, parseDecimalInput, translatePlural, type Language } from '../i18n/language.ts';
import { useLanguage } from '../i18n/languageContext';
import type { DailyRecord, MealEntry, MealType, WorkoutEntry, DailyRecordsMap, UserProfile } from '../types';
import { hasEnergyData, getBalanceTone, formatDateStr, generateUUID, aggregateEnergy, calculateDailyExpenditure, createWeightResolver } from '../utils/helpers';
import { estimateMeal, estimateWorkout } from '../services/aiService';
import { AIRequestError } from '../services/aiTransport';
import { commercialFeatureIssue, commercialIssueFrom, useCommercialExperience, type CommercialIssue } from '../lib/commercialExperience.ts';
import CommercialNotice from './CommercialNotice.tsx';
import { supabase } from '../lib/supabase';
import { ensureMealPhotoUploaded, reviewEntryBase, snapshotEntryRecord, type MealPhotoUploadIntent } from '../lib/entrySubmission';
import { MealPhotoPicker, MealThumbnail } from './MealPhoto';
import { isNativePlatform } from '../lib/mobileEnvironment.ts';
import DiscardDraftDialog from './DiscardDraftDialog';
import EntryFormShell from './EntryFormShell';
import BarcodeMealEntry, { BarcodeSource } from './BarcodeMealEntry';
import { barcodeCopy } from '../i18n/barcode.ts';
import { barcodeAmountLabel, barcodeRecordNotes, type BarcodeNutritionKey, type BarcodeReview } from '../lib/barcodeMeal.ts';
import AutoResizeTextarea from './AutoResizeTextarea';
import EntryEstimateResult, { type EstimateContext } from './EntryEstimateResult';
import { MealMacroFields, MealMacroWriteNotice } from './MealMacroFields';
import { mealMacrosCopy } from '../i18n/mealMacros';
import { mealMacroDraftsFromValues, mealMacrosFromDrafts, reviewMealMacroDrafts, type MealMacroDrafts } from '../lib/mealMacroDrafts';
import { MAX_MEAL_MACRO_GRAMS, MEAL_MACRO_KEYS, readMealMacros, withMacroSources, type MealMacroKey, type MealMacros } from '../lib/mealMacros';
import { mealTypeLabel, mealTypes, recordFailureLabel, recordsCopy, workoutActivityLabel } from '../i18n/records.ts';
import type { RecordWriteFailure } from '../lib/recordFeedback';
import { HabitDraftController, previousMeasurement, validCounter } from '../lib/habitDraft';
import type { RecordWriter } from '../lib/recordFeedback';
import { WORKOUT_GOAL_ACTIVITIES } from '../utils/workoutCategories';
import MealMacroReadout from './MealMacroReadout';
import { FavoriteNotice, FavoriteStar, MealLibrary, type MealTab } from './QuickMeals';
import { ExerciseNotice, ExerciseStar, ExerciseLibrary } from './QuickExercises';
import { exerciseCopy } from '../i18n/quickExercises.ts';
import { exerciseKey, exerciseTemplate, type ExerciseTemplate } from '../lib/quickExercises.ts';
import { useFavoriteCollection, useFavorites, type LibraryRequest } from '../hooks/useFavorites.ts';
import CaloriGlassSelector from './CaloriGlassSelector';
import { quickCopy } from '../i18n/quickMeals.ts';
import { portions, portionLabels, scalePortion, templateKey, templateOf,
  type FavoriteRequest, type Portion, type PortionBase, type Template } from '../lib/quickMeals.ts';

const workoutCategories = Object.values(WORKOUT_GOAL_ACTIVITIES);
type WorkoutCategory = typeof workoutCategories[number];
const exactWorkoutCategory = (activity: string) => workoutCategories.find(category => category.toLowerCase() === activity.trim().toLowerCase()) ?? null;
type EntryEstimate = { calories: number; assumptions: string[]; context: EstimateContext; inputVersion: number; calorieVersion: number; contextKey: string };
type MealEstimate = EntryEstimate & { category: MealType; macros: MealMacros };

const recordErrorAppearance = {
  className: 'home-record-error',
  style: {
    background: 'var(--fit-danger-soft)',
    color: 'var(--fit-danger)',
    border: '1px solid var(--fit-control-line)',
    borderRadius: 'var(--shape-surface)',
    boxShadow: 'inset 0 1px 0 var(--glass-nav-glint), var(--glass-nav-shadow)',
    overflowWrap: 'anywhere' as const,
  },
  iconTheme: { primary: 'var(--fit-danger)', secondary: 'var(--fit-danger-soft)' },
};

function mealTypeAtHour(hour: number): MealType {
  if (hour < 5) return 'Snack';
  if (hour < 12) return 'Desayuno';
  if (hour < 16) return 'Almuerzo';
  if (hour < 20) return 'Merienda';
  return 'Cena';
}

function newMealSchedule() {
  const now = new Date();
  return { time: format(now, 'HH:mm'), type: mealTypeAtHour(now.getHours()), manualType: false };
}

type EstimateFailureKey = 'format' | 'insufficientQuantity' | 'insufficientFood' | 'failed' | 'invalid' | 'session' | 'quota' | 'unavailable' | 'missingActivity' | 'missingMeal' | 'missingDuration';
function estimateRecovery(error: unknown): { key: EstimateFailureKey; status?: number; retryAt?: number } {
  if (!(error instanceof AIRequestError)) return { key: 'failed' };
  const retryAt = error.retryAfterSeconds ? Date.now() + error.retryAfterSeconds * 1000 : undefined;
  const key = error.code === 'provider_invalid_response' ? 'format' : error.code === 'insufficient_quantity' ? 'insufficientQuantity' : error.code === 'insufficient_food' ? 'insufficientFood' : error.status === 401 ? 'session' : error.status === 429 ? 'quota' : error.status === 400 ? 'invalid' : 'unavailable';
  return { key, status: error.status, retryAt };
}

type EntryReceipt = {
  id: string; date: string; name: string; calories: number; estimated: boolean;
} & ({ kind: 'meal'; replacedPhoto: boolean; reclassifiedFrom?: MealType } | { kind: 'workout'; duration: number });

function findReceiptRow(list: HTMLUListElement | null, receipt: EntryReceipt) {
  return Array.from(list?.querySelectorAll<HTMLButtonElement>('[data-entry-id]') ?? [])
    .find(button => button.dataset.entryId === receipt.id && button.dataset.entryKind === receipt.kind);
}

// Only disclosure and explicit row navigation belong here. A date/profile change remounts this small
// presentation component without touching entry forms or pending habit saves.
function DailyRecords({ count, children, receipt, onDismiss, language }: {
  count: number; children: React.ReactNode; receipt: EntryReceipt | null; onDismiss: () => void; language: Language;
}) {
  const copy = home[language].records;
  const [expanded, setExpanded] = useState(false);
  const listId = useId();
  const list = useRef<HTMLUListElement>(null);
  const [destination, setDestination] = useState<EntryReceipt | null>(null);
  useEffect(() => {
    if (!destination) return;
    const row = findReceiptRow(list.current, destination);
    if (!row) return;
    row.focus({ preventScroll: true });
    row.scrollIntoView({ block: 'center', behavior: 'instant' });
    row.dataset.justSaved = 'true';
    const timer = window.setTimeout(() => { delete row.dataset.justSaved; }, 3000);
    return () => { window.clearTimeout(timer); delete row.dataset.justSaved; };
  }, [destination]);
  return <>
    {receipt && <aside className="meal-saved" aria-label={receipt.kind === 'meal' ? copy.mealConfirmation : copy.workoutConfirmation}>
      <div role="status">
        <span className="meal-saved-label"><Check size={16} aria-hidden="true" /> {receipt.kind === 'meal' ? copy.mealSaved : copy.workoutSaved}</span>
        <strong>{receipt.kind === 'meal' ? receipt.name : workoutActivityLabel(language, receipt.name)}</strong>
        <span>{receipt.kind === 'workout' && `${formatNumber(language, receipt.duration)} min · `}{formatNumber(language, receipt.calories, { maximumFractionDigits: 20 })} kcal{receipt.estimated && ` · ${copy.aiEstimate}`} · {formatHomeDate(language, receipt.date, 'short')}</span>
        {receipt.kind === 'meal' && receipt.reclassifiedFrom && <span>{interpolate(copy.originalCategory, { category: mealTypeLabel(language, receipt.reclassifiedFrom) })}</span>}
        {receipt.kind === 'meal' && receipt.replacedPhoto && <span>{copy.photoCleanup}</span>}
      </div>
      <button type="button" className="meal-saved-open" onClick={() => {
        const row = findReceiptRow(list.current, receipt);
        if (!row) return;
        if (row.closest('li:nth-child(n + 5)')) setExpanded(true);
        setDestination(receipt);
        onDismiss();
      }}>{copy.open}</button>
      <button type="button" className="meal-saved-close" aria-label={copy.close} onClick={onDismiss}><X size={18} aria-hidden="true" /></button>
    </aside>}
    <ul ref={list} id={listId} data-expanded={expanded}
      className="daily-records">
      {children}
    </ul>
    {count > 4 && <button type="button" className="daily-records-toggle"
      aria-expanded={expanded} aria-controls={listId} onClick={event => {
        event.stopPropagation();
        setExpanded(value => !value);
      }}>
      {expanded ? copy.showLess : interpolate(copy.showAll, { count: formatNumber(language, count) })}
    </button>}
  </>;
}

type CounterDraft = {
  field: 'steps' | 'water'; date: string; initial: number; mode: 'add' | 'replace'; input: string;
};

function HabitUndo({ controller, change, language }: {
  controller: HabitDraftController;
  change: NonNullable<ReturnType<HabitDraftController['view']>['undo']>;
  language: Language;
}) {
  const expires = change.receipt?.expires ?? 0;
  const notice = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const element = notice.current;
    if (!element) return;
    // Keep the quick buttons available when they sit just above the navigation bar.
    const cards = element.closest('.daily-panel')?.querySelector('.daily-habits');
    const bounds = cards?.getBoundingClientRect();
    const box = element.getBoundingClientRect();
    if (bounds && bounds.bottom > box.top && bounds.top < box.bottom) element.dataset.raised = 'true';
  }, []);
  const [visible, setVisible] = useState(() => Date.now() < expires);
  useEffect(() => {
    const timer = setTimeout(() => setVisible(false), Math.max(0, expires - Date.now()));
    return () => clearTimeout(timer);
  }, [expires]);
  if (!visible) return null;
  const copy = home[language].habits;
  const delta = change.after - (change.before ?? 0);
  const amount = change.field === 'weight' ? formatDecimalInput(language, change.after) + ' kg'
    : (delta > 0 ? '+' : '') + formatNumber(language, delta) + (change.field === 'water' ? ' ml' : '');
  return <aside className="habit-undo" ref={notice}>
    <span role="status">{copy[change.field]} · {amount}</span>
    <button type="button" onClick={() => controller.undo(change.date, change)}>{copy.undo}</button>
  </aside>;
}

function HabitSaveConfirmation({ confirmedAt, label }: { confirmedAt: number; label: string }) {
  const expiresAt = confirmedAt + 3000;
  const [visible, setVisible] = useState(() => Date.now() < expiresAt);
  useEffect(() => {
    if (!visible) return;
    const timer = setTimeout(() => setVisible(false), Math.max(0, expiresAt - Date.now()));
    return () => clearTimeout(timer);
  }, [expiresAt, visible]);
  return visible ? <span data-state="saved"><span aria-hidden="true">✓ </span>{label}</span> : null;
}

type RecordItem = (MealEntry & { _type: 'meal' }) | (WorkoutEntry & { _type: 'workout' });
type RecordSelection = { scope: string; item: RecordItem };

function findSelectedRecord(record: DailyRecord, item: RecordItem): RecordItem | undefined {
  if (item._type === 'meal') {
    const meal = record.meals.find(entry => entry.id === item.id);
    return meal && { ...meal, _type: 'meal' };
  }
  const workout = record.workouts.find(entry => entry.id === item.id);
  return workout && { ...workout, _type: 'workout' };
}

function ConfirmRecordDeletion({ item, date, deleting, available, error, onCancel, onConfirm, language }: {
  item: RecordItem; date: string; deleting: boolean; available: boolean; error?: string;
  onCancel: () => void; onConfirm: () => void; language: Language;
}) {
  const copy = home[language].records;
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const confirm = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  useLayoutEffect(() => {
    const element = dialog.current!;
    element.showModal();
    cancel.current?.focus({ preventScroll: true });
    return () => element.close();
  }, []);
  useLayoutEffect(() => {
    if (error && !dialog.current?.contains(document.activeElement)) {
      (available ? confirm : cancel).current?.focus({ preventScroll: true });
    }
  }, [error, available]);
  const meal = item._type === 'meal';
  return <dialog ref={dialog} data-record-delete className="profile-dialog" aria-labelledby={titleId} aria-describedby={descriptionId}
    onCancel={event => { event.preventDefault(); if (!deleting) onCancel(); }}>
    <div className="profile-dialog-body record-delete-dialog">
      <h2 id={titleId} className="profile-section-title">{meal ? copy.removeMeal : copy.removeWorkout}</h2>
      <p id={descriptionId}>
        <strong>{meal ? item.name : (workoutActivityLabel(language, item.activity) || '—')}</strong>
        <span className="block">{date}{item.time && ` · ${formatHomeTime(language, item.time)}`}{!meal && ` · ${Number.isFinite(item.duration) ? formatNumber(language, item.duration) : '—'} min`} · {Number.isFinite(item.calories) ? formatNumber(language, item.calories, { maximumFractionDigits: 20 }) : '—'} kcal</span>
      </p>
      {error && <p className="record-delete-error" role="alert">{error}</p>}
      {!available && !deleting && <p className="record-delete-error" role="status">{copy.removedRecord}</p>}
      {deleting && <p role="status">{copy.removing}</p>}
      <div className="profile-actions profile-form-actions">
        <button ref={cancel} type="button" disabled={deleting} className="profile-button profile-button-neutral" onClick={onCancel}>{copy.cancel}</button>
        <button ref={confirm} type="button" disabled={deleting || !available} className="profile-button profile-button-danger" onClick={onConfirm}>{copy.remove}</button>
      </div>
    </div>
  </dialog>;
}

interface DailyPanelProps {
  workoutRequest?: LibraryRequest<ExerciseTemplate>;
  favoriteRequest?: FavoriteRequest;
  onRepeatToday?: () => boolean;
  record: DailyRecord | undefined;
  dateStr: string;
  onUpdateRecord: RecordWriter;
  profile: UserProfile;
  selectedGroup?: { type: 'day'|'week'|'month'|'year', label: string, dates: string[] } | null;
  records?: DailyRecordsMap;
  habitDrafts?: HabitDraftController | null;
  onRecordsHeadingReady?: (element: HTMLHeadingElement | null) => void;
  onEntryActiveChange?: (active: boolean) => void;
  onReturnToHistory?: () => void;
}

const habitRecord = (props: DailyPanelProps, day: string) => snapshotEntryRecord(
  (day === props.dateStr ? props.record : props.records?.[day]) ?? { dateStr: day, date: new Date(day + 'T12:00:00'),
    meals: [], workouts: [], steps: 0, water: 0, version: null }, props.profile.recordGeneration);

const DailyPanel: React.FC<DailyPanelProps> = (props) => {
  const { language } = useLanguage();
  const commercial = useCommercialExperience()?.resource;
  const commercialStatus = commercial?.status === 'ready' ? commercial.value : undefined;
  const copy = home[language];
  const { energy: energyCopy, habits: habitCopy, records: recordCopy } = copy;
  const displayNumber = (value: number) => formatNumber(language, value);
  const displayCalories = (value: number) => !Number.isFinite(value) ? '—' : formatNumber(language, value, { maximumFractionDigits: 20 });
  const signed = (value: number) => `${value > 0 ? '+' : ''}${displayNumber(value)}`;
  const { record, dateStr, onUpdateRecord, profile, selectedGroup, records, habitDrafts, onRecordsHeadingReady, onEntryActiveChange } = props;
  const [activeTab, setActiveTab] = useState<'comida' | 'entrenamiento' | null>(null);
  const dayContextId = useId();

  // Default empty record if none exists for this day
  const currentRecord: DailyRecord = record || {
    dateStr,
    date: new Date(dateStr),
    meals: [],
    workouts: [],
    steps: 0,
    water: 0,
    version: null,
    generation: profile.recordGeneration,
  };

  const isGroup = selectedGroup && selectedGroup.type !== 'day';
  const detailScope = JSON.stringify([profile.user_id ?? profile.id, dateStr, profile.recordGeneration, selectedGroup?.type ?? 'day']);
  const [selection, setSelection] = useState<RecordSelection | null>(null);
  const [deletion, setDeletion] = useState<{ deleting?: boolean; error?: 'removalFailed' | 'removalConflict' } | null>(null);
  const [deletionNotice, setDeletionNotice] = useState<{ scope: string; message: 'mealRemoved' | 'photoCleanupAfterRemoval' | 'workoutRemoved' } | null>(null);
  const deletionLock = useRef<RecordSelection | null>(null);
  const recordOpener = useRef<HTMLButtonElement>(null);
  const detailDeleteButton = useRef<HTMLButtonElement>(null);
  const recordsHeading = useRef<HTMLHeadingElement>(null);

  const detail = selection?.scope === detailScope ? selection : null;
  if (selection && !detail) {
    setSelection(null);
    setDeletion(null);
  }
  if (deletionNotice && deletionNotice.scope !== detailScope) setDeletionNotice(null);
  useLayoutEffect(() => () => { deletionLock.current = null; }, [detailScope]);
  useEffect(() => {
    if (deletionNotice?.scope === detailScope) recordsHeading.current?.focus();
  }, [deletionNotice, detailScope]);

  const liveDetailItem = detail && findSelectedRecord(currentRecord, detail.item);
  const detailModalItem = liveDetailItem ?? detail?.item;
  const deleting = deletion?.deleting ?? false;

  const today = formatDateStr(new Date());
  const weightAt = useMemo(() => createWeightResolver(profile, records), [profile, records]);
  const dayWeight = weightAt(dateStr);
  const energy = dailyEnergy(profile, currentRecord, dateStr, dayWeight);
  const { expenditure, target, remaining } = energy;
  const targets = !isGroup && dateStr <= today && (!profile.targetStatus || profile.targetStatus === 'ready')
    ? targetsOn(profile.targetHistory, dateStr) : undefined;
  // A reconstructed automatic goal is not proof of a past daily target.
  const dailyTarget = targets && (dateStr === today || targets.calories !== undefined) ? target : null;
  const en = language === 'en';
  const summary = aggregateEnergy(records || {}, isGroup ? selectedGroup.dates : [dateStr], profile, today, weightAt);
  const ingested = isGroup ? summary.consumed : energy.consumed ?? 0;
  const balance = isGroup ? summary.balance : energy.balance;
  const classifiedBalance = isGroup ? summary.averageBalance : balance;
  const balanceLabel = energyBalanceLabel(language, classifiedBalance);
  const balanceTone = getBalanceTone(classifiedBalance);
  // Presentation only: calculations and their numeric breakdown stay unchanged.
  const noDailyEnergy = !isGroup && !hasEnergyData(currentRecord);
  const provisionalBalance = isGroup ? !summary.days : !noDailyEnergy && balance === null;
  const incomplete = provisionalBalance && (isGroup
    ? selectedGroup.dates.some(date => date <= today && records?.[date]?.meals.length)
    : currentRecord.meals.length > 0);

  const totalEntries = currentRecord.meals.length + currentRecord.workouts.length;
  const comparisonExpenditure = isGroup ? summary.days ? summary.expenditure :
    [...new Set(selectedGroup.dates)].reduce((sum,date) => date <= today && hasEnergyData(records?.[date])
      ? sum + calculateDailyExpenditure(profile, records?.[date], weightAt(date)) : sum,0) : expenditure;
  const scaleMax = Math.max(ingested, comparisonExpenditure, 1);
  const energyRows = [
    { key: 'intake', label: energyCopy.intake, value: ingested, known: !noDailyEnergy && !provisionalBalance },
    { key: 'expenditure', label: energyCopy.expenditure, value: comparisonExpenditure,
      known: !noDailyEnergy && (!isGroup || !!summary.days || comparisonExpenditure > 0) },
  ];

  const panelTitle = copy.summaries[selectedGroup?.type ?? 'day'];
  const panelSubtitle = isGroup ? selectedGroup.label : formatHomeDate(language, dateStr, 'short');

  // --- Handlers ---
  const closeDetail = () => {
    if (deletionLock.current) return;
    setDeletion(null);
    setSelection(null);
  };

  const cancelRecordDeletion = () => {
    if (deletionLock.current) return;
    setDeletion(null);
    const button = detailDeleteButton.current;
    window.requestAnimationFrame(() => {
      if (button?.isConnected) button.focus({ preventScroll: true });
    });
  };

  const confirmRecordDeletion = async () => {
    if (!detail || !liveDetailItem || deletionLock.current) return;
    deletionLock.current = detail;
    setDeletion({ deleting: true });
    const meal = liveDetailItem._type === 'meal';
    // Use the currently published version/generation. The record writer's CAS
    // rejects concurrent changes that have yet to reach this view.
    const base = snapshotEntryRecord(currentRecord, profile.recordGeneration);
    const candidate = meal
      ? { ...base, meals: base.meals.filter(entry => entry.id !== liveDetailItem.id) }
      : { ...base, workouts: base.workouts.filter(entry => entry.id !== liveDetailItem.id) };
    let confirmed = false;
    let failure: 'removalFailed' | 'removalConflict' = 'removalFailed';
    try {
      confirmed = await onUpdateRecord(dateStr, candidate, { feedback: 'contextual', onFailure: reason => {
        if (reason.kind === 'conflict') failure = 'removalConflict';
      } });
    } catch { /* Keep the confirmation available for retry. */ }
    if (deletionLock.current !== detail) return;
    deletionLock.current = null;
    if (!confirmed) {
      setDeletion({ error: failure });
      return;
    }
    // Photo storage cleanup stays separate from the confirmed record write.
    const message = liveDetailItem._type === 'meal'
      ? liveDetailItem.photo_path ? 'photoCleanupAfterRemoval' : 'mealRemoved'
      : 'workoutRemoved';
    closeDetail();
    setDeletionNotice({ scope: detailScope, message });
  };

  const handleSetWeight = async (weight: number) => {
    const previous = weightDraftBaseRef.current;
    if (savingWeightRef.current || !previous || previous.dateStr !== dateStr || habit.hasPendingChanges) return false;
    savingWeightRef.current = true;
    setSavingWeight(true);
    try {
      const base = reviewEntryBase(previous, currentRecord, profile.recordGeneration, () => window.confirm(recordsCopy[language].entry.changedDay));
      if (!base) return false;
      weightDraftBaseRef.current = base;
      if (!await onUpdateRecord(dateStr, { ...base, weight }, {
        feedback: 'contextual', onConfirmed: habitController.weightConfirmation(base, weight),
      })) throw new Error('Guardado no confirmado');
      weightDraftBaseRef.current = null;
      setWeightDate(null);
      return true;
    } catch {
      toast.error(habitCopy.weightFailure, recordErrorAppearance);
      return false;
    } finally {
      savingWeightRef.current = false;
      setSavingWeight(false);
    }
  };

  // --- Forms State ---
  const [discard, setDiscard] = useState<(() => void) | null>(null);
  const entryChanged = useRef(false);
  const markEntryChanged = () => { entryChanged.current = true; };
  const [mealError, setMealError] = useState<RecordWriteFailure | 'unconfirmed' | 'macroUnavailable' | ''>('');
  const [entryReceipt, setEntryReceipt] = useState<EntryReceipt | null>(null);
  const [editingMealId, setEditingMealId] = useState<string | null>(null);
  const quick = quickCopy[language];
  const entryContent = useRef<HTMLDivElement>(null);
  const [sourceTab, setSourceTab] = useState<MealTab>('manual');
  useLayoutEffect(() => {
    if (entryContent.current) entryContent.current.scrollTop = 0;
  }, [sourceTab]);
  const [portion, setPortion] = useState<PortionBase>();
  const [favoriteSource, setFavoriteSource] = useState<{ id: string; key: string }>();
  const [nutritionNotice, setNutritionNotice] = useState<'invalid' | 'changed'>();
  const favorites = useFavorites(profile.user_id, props.favoriteRequest,
    activeTab === 'comida' || liveDetailItem?._type === 'meal');
  const [counter, setCounter] = useState<CounterDraft | null>(null);
  const habitOpener = useRef<HTMLButtonElement>(null);
  if (counter && counter.date !== dateStr) setCounter(null);

  const [weightDate, setWeightDate] = useState<string | null>(null);
  const isEditingWeight = weightDate === dateStr;
  if (weightDate && !isEditingWeight) setWeightDate(null);
  const [editWeightVal, setEditWeightVal] = useState('');
  const [weightInvalid, setWeightInvalid] = useState(false);
  const savingWeightRef = useRef(false);
  const [savingWeight, setSavingWeight] = useState(false);
  const weightDraftBaseRef = useRef<DailyRecord | null>(null);

  const [mealName, setMealName] = useState('');
  const [mealSchedule, setMealSchedule] = useState(newMealSchedule);
  const { type: mealType, time: mealTime } = mealSchedule;
  const [mealCals, setMealCals] = useState<number | ''>('');
  const [mealMacroEditor, setMealMacroEditor] = useState<{ baseline: MealMacroDrafts; estimated: MealMacroDrafts; edited: MealMacroDrafts }>({
    baseline: {}, estimated: {}, edited: {},
  });
  const mealMacroReview = reviewMealMacroDrafts(mealMacroEditor.baseline, mealMacroEditor.estimated, mealMacroEditor.edited);
  const hasMealMacroChanges = Object.keys(mealMacroReview.changes).length > 0;
  const mealMacrosWritable = profile.mealMacrosWritable === true;
  const mealMacroWriteAvailable = useRef(mealMacrosWritable);
  useLayoutEffect(() => { mealMacroWriteAvailable.current = mealMacrosWritable; }, [mealMacrosWritable]);
  const [mealDetails, setMealDetails] = useState('');
  const [lookingUpBarcode, setLookingUpBarcode] = useState(false);
  const [barcodeReview, setBarcodeReview] = useState<BarcodeReview | null>(null);
  const barcodeCorrections = useRef(new Set<BarcodeNutritionKey>());
  const barcodeTrigger = useRef<HTMLButtonElement>(null);
  const barcodeReviewNotice = useRef<HTMLDivElement>(null);
  const [mealPhoto, setMealPhoto] = useState<Blob | null>(null);
  const [mealPhotoRemoved, setMealPhotoRemoved] = useState(false);
  const [estimateFailure, setEstimateFailure] = useState<ReturnType<typeof estimateRecovery> | null>(null);
  const [commercialIssue, setCommercialIssue] = useState<CommercialIssue | null>(null);
  const [retryDeadlines, setRetryDeadlines] = useState<Record<string, number>>({});
  const estimateModality = profile.id + (mealPhoto && (activeTab === 'comida' || editingMealId) ? ':image' : ':text');
  const deadline = retryDeadlines[estimateModality] ?? 0;
  useEffect(() => {
    if (!deadline) return;
    const timer = setTimeout(() => setRetryDeadlines(previous => {
      const next = { ...previous };
      if (next[estimateModality] === deadline) delete next[estimateModality];
      return next;
    }), Math.max(0, deadline - Date.now()));
    return () => clearTimeout(timer);
  }, [deadline, estimateModality]);
  const estimationBlocked = !!deadline || estimateFailure?.status === 401
    || (estimateFailure?.status === 429 && !estimateFailure.retryAt);
  const estimationFailed = (error: unknown, kind: 'mealEstimate' | 'workoutEstimate', modality: 'text' | 'image') => {
    const issue = commercialIssueFrom(error, { feature: kind, modality });
    if (issue) { setCommercialIssue(issue); return; }
    const failure = estimateRecovery(error);
    setEstimateFailure(failure);
    const until = failure.retryAt;
    if (until) setRetryDeadlines(previous => ({ ...previous, [estimateModality]: until }));
  };
  const [workEstimate, setWorkEstimate] = useState<EntryEstimate | null>(null);
  const [mealEstimate, setMealEstimate] = useState<MealEstimate | null>(null);
  // One synchronous lock across the existing estimator controls; closing never starts a second call.
  const estimateBusyRef = useRef(false);
  const estimateSessionRef = useRef(0);
  const workInputVersion = useRef(0);
  const workCalorieVersion = useRef(0);
  const mealInputVersion = useRef(0);
  const mealCalorieVersion = useRef(0);
  const [estimateVersions, setEstimateVersions] = useState({ workInput: 0, workCalories: 0, mealInput: 0, mealCalories: 0 });
  const estimateContextKey = `${profile.user_id ?? profile.id}:${profile.id}:${dateStr}`;
  const reviseEstimate = (kind: keyof typeof estimateVersions) => {
    markEntryChanged();
    const reference = { workInput: workInputVersion, workCalories: workCalorieVersion, mealInput: mealInputVersion, mealCalories: mealCalorieVersion }[kind];
    const next = ++reference.current;
    setEstimateVersions(previous => ({ ...previous, [kind]: next }));
    if (kind === 'mealInput' && !portion) setMealMacroEditor(previous => ({ ...previous, estimated: {} }));
  };
  const changeMealMacro = (key: MealMacroKey, value: string) => {
    if (barcodeReview) barcodeCorrections.current.add(key);
    setMealMacroEditor(previous => ({ ...previous, edited: { ...previous.edited, [key]: value } }));
  };
  const [estimating, setEstimating] = useState(false);
  const [savingMeal, setSavingMeal] = useState(false);
  const [photoProcessing, setPhotoProcessing] = useState(false);
  const isNativePhotoFlow = isNativePlatform();
  const photoBlocksClose = photoProcessing && !isNativePhotoFlow;
  const savingMealRef = useRef(false);
  const mealDraftRef = useRef<{ id: string; base: DailyRecord; upload: MealPhotoUploadIntent | null; fallbackTime?: string } | null>(null);

  const [editingWorkoutId, setEditingWorkoutId] = useState<string | null>(null);
  const [workActivity, setWorkActivity] = useState('');
  const [workCategory, setWorkCategory] = useState<WorkoutCategory | null>(null);
  const selectedWorkCategory = workCategory ?? exactWorkoutCategory(workActivity);
  const [workDuration, setWorkDuration] = useState<number | ''>('');
  const [workCals, setWorkCals] = useState<number | ''>('');
  const [workDetails, setWorkDetails] = useState('');
  const [workDistance, setWorkDistance] = useState('');
  const [workPace, setWorkPace] = useState('');
  const exercise = exerciseCopy[language];
  const library = useFavoriteCollection(profile.user_id, props.workoutRequest,
    activeTab === 'entrenamiento' || liveDetailItem?._type === 'workout', exerciseKey);
  const [workIntensity, setWorkIntensity] = useState<ExerciseTemplate['meta']['intensity']>(null);
  const [workSource, setWorkSource] = useState<ExerciseTemplate['meta']['source']>(null);
  const [reference, setReference] = useState(false);
  const [reused, setReused] = useState(false);
  const [reviewEnergy, setReviewEnergy] = useState(false);
  const [workFavorite, setWorkFavorite] = useState<{ id: string; key: string }>();
  const [workTime, setWorkTime] = useState('');
  const [savingWorkout, setSavingWorkout] = useState(false);
  const savingWorkoutRef = useRef(false);
  const workoutDraftRef = useRef<{ id: string; base: DailyRecord; fallbackTime?: string } | null>(null);

  const entryActive = !!(activeTab || editingMealId || editingWorkoutId || counter || isEditingWeight);
  useEffect(() => { onEntryActiveChange?.(entryActive); }, [entryActive, onEntryActiveChange]);

  const clearEstimates = () => {
    estimateSessionRef.current += 1;
    setEstimateFailure(null);
    setCommercialIssue(null);
    setWorkEstimate(null);
    setMealEstimate(null);
  };

  useLayoutEffect(() => {
    estimateSessionRef.current += 1;
    return () => { estimateSessionRef.current += 1; };
  }, [estimateContextKey]);

  const selectMealType = (type: MealType) => {
    markEntryChanged();
    setMealSchedule(previous => ({ ...previous, type, manualType: true }));
  };

  const changeMealTime = (time: string) => {
    const valid = /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time);
    setMealSchedule(previous => ({
      ...previous, time,
      type: !previous.manualType && valid ? mealTypeAtHour(Number(time.slice(0, 2))) : previous.type,
    }));
  };

  const changeWorkoutInput = (notesOnly = false) => {
    reviseEstimate('workInput');
    if (workCals !== '' && (workSource === 'estimated' || (!notesOnly && (reused || editingWorkoutId || workSource === 'external')))) {
      setWorkCals('');
      setWorkSource(null);
      setReviewEnergy(true);
    }
  };
  const changeActivity = (value: string) => {
    changeWorkoutInput();
    // A selected shortcut may describe a custom routine. Clearing the field
    // or replacing a copied activity also releases its old category.
    setWorkCategory(exactWorkoutCategory(value) ?? (!value.trim() || (reused && reference) ? null : workCategory));
    setWorkActivity(value);
  };
  const changeCalories = (value: string) => {
    reviseEstimate('workCalories');
    setReference(false);
    setReviewEnergy(false);
    setWorkSource(value === '' ? null : 'manual');
    setWorkCals(value === '' ? '' : Number(value));
  };
  const changeDuration = (minutes: number | '') => {
    if (minutes === workDuration) return;
    changeWorkoutInput();
    setWorkDuration(minutes);
  };
  const selectWorkCategory = (category: WorkoutCategory) => {
    if (selectedWorkCategory !== category) changeWorkoutInput();
    setWorkCategory(category);
    setReference(false);
    // Quick labels can replace other quick labels; a free description is always preserved.
    if (!workActivity.trim() || exactWorkoutCategory(workActivity)) setWorkActivity(category);
  };

  const resetForms = () => {
    setSourceTab('manual');
    setPortion(undefined);
    setFavoriteSource(undefined);
    setNutritionNotice(undefined);
    setEntryReceipt(null);
    setMealError('');
    entryChanged.current = false;
    mealDraftRef.current = null;
    workoutDraftRef.current = null;
    clearEstimates();
    setEditingMealId(null);
    setMealName('');
    setMealCals('');
    setMealMacroEditor({ baseline: {}, estimated: {}, edited: {} });
    setMealDetails('');
    setLookingUpBarcode(false);
    setBarcodeReview(null);
    barcodeCorrections.current.clear();
    setMealPhoto(null);
    setPhotoProcessing(false);
    setMealPhotoRemoved(false);
    setWorkCategory(null);
    setWorkIntensity(null);
    setWorkSource(null);
    setReused(false);
    setReference(false);
    setReviewEnergy(false);
    setWorkFavorite(undefined);

    setEditingWorkoutId(null);
    setWorkActivity('');
    setWorkDuration('');
    setWorkCals('');
    setWorkDetails('');
    setWorkDistance('');
    setWorkPace('');
    setWorkTime('');
  };

  const openEntry = (tab: 'comida' | 'entrenamiento') => {
    if (entryActive || savingMealRef.current || savingWorkoutRef.current) return;
    resetForms();
    setDeletionNotice(null);
    setActiveTab(tab);
    const base = snapshotEntryRecord(currentRecord, profile.recordGeneration);
    if (tab === 'comida') {
      mealDraftRef.current = { id: generateUUID(), base, upload: null };
      setMealSchedule(newMealSchedule());
    } else {
      workoutDraftRef.current = { id: generateUUID(), base };
      setWorkTime(format(new Date(), 'HH:mm'));
    }
  };

  const applyNutrition = (meal: Template) => {
    setMealName(meal.name);
    setMealCals(meal.calories ?? '');
    const edited = mealMacroDraftsFromValues(language, meal, true);
    const estimated: MealMacroDrafts = {};
    for (const key of meal.estimatedMacros) {
      estimated[key] = edited[key];
      delete edited[key];
    }
    setMealMacroEditor({ baseline: {}, edited, estimated });
    setNutritionNotice(undefined);
    markEntryChanged();
  };

  const reuse = (meal: Template, favoriteId?: string, repeat = false) => {
    if (savingMealRef.current || photoProcessing || estimating) return;
    if (repeat) {
      if (dateStr !== today && !props.onRepeatToday?.()) return;
      closeDetail();
    } else if (entryChanged.current && !window.confirm(quick.replace)) return;
    resetForms();
    const base = habitRecord(props, repeat ? today : dateStr);
    mealDraftRef.current = { id: generateUUID(), base, upload: null };
    setMealSchedule({ ...newMealSchedule(), type: meal.type, manualType: true });
    setPortion({ template: meal, amount: '1' });
    if (favoriteId) setFavoriteSource({ id: favoriteId, key: templateKey(meal) });
    applyNutrition(meal);
    setActiveTab('comida');
  };

  const reuseExercise = (template: ExerciseTemplate, favoriteId?: string, repeat = false) => {
    if (savingWorkoutRef.current || estimating) return;
    if (repeat) {
      if (dateStr !== today && !props.onRepeatToday?.()) return;
      closeDetail();
    } else if (entryChanged.current && !window.confirm(exercise.replace)) return;
    resetForms();
    workoutDraftRef.current = { id: generateUUID(), base: habitRecord(props, repeat ? today : dateStr) };
    setReused(true);
    setReference(true);
    setWorkTime(format(new Date(), 'HH:mm'));
    setWorkActivity(template.activity);
    setWorkCategory(template.meta.category);
    setWorkDuration(template.duration ?? '');
    setWorkIntensity(template.meta.intensity);
    setWorkCals(template.calories ?? '');
    setWorkSource(template.meta.source);
    setWorkDistance(template.distance == null ? '' : formatDecimalInput(language,template.distance));
    setWorkPace(template.pace ?? '');
    if (favoriteId) setWorkFavorite({ id: favoriteId, key: exerciseKey(template) });
    setActiveTab('entrenamiento');
    markEntryChanged();
  };

  const currentTemplate = () => {
    const grams = mealMacrosFromDrafts(mealMacroReview.visible);
    if (!grams) return null;
    return templateOf({ ...withMacroSources(undefined, grams, mealMacroEditor.estimated, mealMacroEditor.edited),
      name: mealName, type: mealType, calories: mealCals === '' ? null : mealCals });
  };

  const changePortion = (amount: Portion) => {
    if (!portion || savingMeal || estimating || photoProcessing) return;
    const current = currentTemplate();
    if (!current || (mealCals !== '' && (mealCals < 0 || !Number.isInteger(mealCals)))) {
      setNutritionNotice('invalid');
      return;
    }
    const next = scalePortion(portion, amount, current);
    if ((next.scaled.calories ?? 0) > 2_147_483_647 ||
        MEAL_MACRO_KEYS.some(key => (next.scaled[key] ?? 0) > MAX_MEAL_MACRO_GRAMS)) {
      setNutritionNotice('invalid');
      return;
    }
    clearEstimates();
    setPortion(next.base);
    applyNutrition(next.scaled);
  };

  const updateFavorite = () => {
    const template = currentTemplate();
    if (!template?.name || mealCals === '' || mealCals < 0 || !Number.isInteger(mealCals)) {
      setNutritionNotice('invalid');
      return;
    }
    if (!favoriteSource || favorites.index.get(favoriteSource.key)?.id !== favoriteSource.id) return;
    if (window.confirm(quick.confirm)) {
      const id = favoriteSource.id;
      void favorites.change(id, template).then(saved => {
        if (saved) setFavoriteSource(previous => previous?.id === id ? { id, key: templateKey(template) } : previous);
      });
    }
  };

  const requestClose = (close: () => void) => {
    if (entryChanged.current) setDiscard(() => close);
    else close();
  };
  const closeWeight = () => {
    if (savingWeightRef.current) return;
    setWeightDate(null);
    weightDraftBaseRef.current = null;
    entryChanged.current = false;
  };
  const closeEntry = () => {
    if (savingMealRef.current || savingWorkoutRef.current || photoBlocksClose) return;
    if (lookingUpBarcode) setLookingUpBarcode(false);
    requestClose(() => {
      resetForms();
      setActiveTab(null);
    });
  };
  const [, setHabitRevision] = useState(0);
  const [habitReview, setHabitReview] = useState<DailyRecord | null>(null);
  const [localHabitDrafts] = useState(() => new HabitDraftController(day => habitRecord(props, day), props.onUpdateRecord));
  const habitController = habitDrafts ?? localHabitDrafts;
  const habit = habitController.view(dateStr, currentRecord);
  const habitIsSaving = habit.status === 'saving' || (habit.status === 'editing' && habit.hasPendingChanges);
  const habitIsEditing = habit.status === 'editing' || !!counter;
  const localWater = habit.water;
  const previousWeight = isEditingWeight ? previousMeasurement(
    records ?? profile.records ?? {}, dateStr,
  ) : undefined;
  const adjust = (field: CounterDraft['field'], delta: number) => {
    setEntryReceipt(null);
    habitController.add(dateStr, field, delta);
  };
  const openCounter = (field: CounterDraft['field'], trigger: HTMLButtonElement) => {
    setEntryReceipt(null);
    habitOpener.current = trigger;
    habitController.begin(dateStr);
    setCounter({ field, initial: habit[field], date: dateStr, mode: 'add', input: '' });
  };
  const quantity = counter && /^\d+$/.test(counter.input) ? Number(counter.input) : NaN;
  const result = counter?.mode === 'add' ? counter.initial + quantity : quantity;
  const validQuantity = validCounter(result) && (counter?.mode !== 'add' || quantity > 0);
  const closeCounter = () => {
    if (counter) habitController.cancelEdit(counter.date);
    setCounter(null);
  };
  useEffect(() => { localHabitDrafts.configure(day => habitRecord(props, day), props.onUpdateRecord); }, [localHabitDrafts, props]);
  useEffect(() => { localHabitDrafts.resetOwner(); localHabitDrafts.connect(); }, [localHabitDrafts, profile.id]);
  useEffect(() => {
    habitController.connect();
    const unsubscribe = habitController.subscribe(() => setHabitRevision(value => value + 1));
    return () => { unsubscribe(); if (!habitDrafts) habitController.dispose(); };
  }, [habitController, habitDrafts]);
  const { entry: entryText, estimate: estimateText } = recordsCopy[language];
  const barcodeText = barcodeCopy[language];
  const barcodePortionText = barcodeReview?.amount
    ? interpolate(barcodeText.recordAmount, { amount: barcodeAmountLabel(language, barcodeReview.amount) })
    : '';

  const applyBarcodeReview = (review: BarcodeReview) => {
    const samePortion = barcodeReview?.product === review.product
      && barcodeReview.amount?.value === review.amount?.value && barcodeReview.amount?.unit === review.amount?.unit;
    setLookingUpBarcode(false);
    requestAnimationFrame(() => barcodeReviewNotice.current?.focus({ preventScroll: true }));
    if (samePortion) return;
    setPortion(undefined);
    setFavoriteSource(undefined);
    setNutritionNotice(undefined);
    clearEstimates();
    markEntryChanged();
    setMealError('');
    setMealName(previous => review.product.name || previous);
    setMealCals(review.nutrition.calories ?? '');
    setMealMacroEditor({ baseline: {}, estimated: {}, edited: mealMacroWriteAvailable.current
      ? mealMacroDraftsFromValues(language, review.nutrition, true) : {} });
    barcodeCorrections.current.clear();
    setBarcodeReview(review);
  };

  const backFromBarcode = () => {
    setLookingUpBarcode(false);
    requestAnimationFrame(() => (barcodeReviewNotice.current ?? barcodeTrigger.current)?.focus({ preventScroll: true }));
  };
  const handleEstimateMeal = async () => {
    if (estimateBusyRef.current || estimationBlocked || (isNativePhotoFlow && photoProcessing)) return;
    if (!mealName.trim() && !mealPhoto) { setEstimateFailure({ key: 'missingMeal' }); return; }
    setEstimateFailure(null);
    setCommercialIssue(null);
    estimateBusyRef.current = true;
    const session = estimateSessionRef.current;
    const inputVersion = mealInputVersion.current;
    const calorieVersion = mealCalorieVersion.current;
    const sameFoodInput = () => session === estimateSessionRef.current && inputVersion === mealInputVersion.current;
    const context: EstimateContext = { kind: 'meal', name: mealName };
    setEstimating(true);
    try {
      const attachment = mealPhoto ? { kind: 'image' as const, mimeType: 'image/jpeg', data: await new Promise<string>((resolve, reject) => {
        const reader = new FileReader(); reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
        reader.onerror = reject; reader.readAsDataURL(mealPhoto);
      }) } : undefined;
      if (!sameFoodInput()) return;
      const details = [mealDetails, barcodePortionText].filter(Boolean).join('\n');
      const result = await estimateMeal({ name: mealName, details, type: mealType, attachment }, language);
      if (!sameFoodInput()) return;
      markEntryChanged();
      // Keep the category sent to the estimator even if the draft was reclassified while it ran.
      const macros = mealMacroWriteAvailable.current ? readMealMacros({ ...result }) : {};
      setNutritionNotice(undefined);
      setMealEstimate({ calories: result.calories, assumptions: result.assumptions, context, inputVersion, calorieVersion,
        contextKey: estimateContextKey, category: mealType, macros });
      if (mealMacroWriteAvailable.current) {
        const estimated = mealMacroDraftsFromValues(language, macros, true);
        setMealMacroEditor(previous => ({ ...previous, estimated }));
      }
      if (calorieVersion === mealCalorieVersion.current) {
        barcodeCorrections.current.delete('calories');
        setMealCals(result.calories);
        if (!mealName.trim()) setMealName(result.description);
      }
    } catch (error) {
      if (sameFoodInput()) estimationFailed(error, 'mealEstimate', mealPhoto ? 'image' : 'text');
    } finally { estimateBusyRef.current = false; setEstimating(false); }
  };

  const handleEstimateWorkout = async () => {
    if (estimateBusyRef.current || estimationBlocked) return;
    const restricted = commercialFeatureIssue(commercialStatus, { feature: 'workoutEstimate', modality: 'text' });
    if (restricted) { setCommercialIssue(restricted); commercial?.refresh(); return; }
    if (!workActivity.trim()) { setEstimateFailure({ key: 'missingActivity' }); return; }
    if (!workDuration || workDuration <= 0) { setEstimateFailure({ key: 'missingDuration' }); return; }
    setEstimateFailure(null);
    setCommercialIssue(null);
    estimateBusyRef.current = true;
    const session = estimateSessionRef.current;
    const inputVersion = workInputVersion.current;
    const calorieVersion = workCalorieVersion.current;
    const context: EstimateContext = { kind: 'workout', activity: selectedWorkCategory ?? workActivity, duration: workDuration };
    const details = [
      workCategory && exactWorkoutCategory(workActivity) !== workCategory && 'Tipo de actividad: ' + workCategory + '.',
      workIntensity && exercise.intensity + ': ' + exercise[workIntensity] + '.',
      workDistance && workDistance + ' km.', workPace && entryText.pace + ': ' + workPace + '.', workDetails,
    ].filter(Boolean).join(' ');
    setEstimating(true);
    try {
      const result = await estimateWorkout({ activity: workActivity, duration: Number(workDuration), details,
        profile: { sex: profile.sex, age: profile.age, weight: dayWeight, height: profile.height } }, language);
      if (session !== estimateSessionRef.current) return;
      markEntryChanged();
      setWorkEstimate({ calories: result.calories, assumptions: result.assumptions, context, inputVersion, calorieVersion, contextKey: estimateContextKey });
      if (inputVersion === workInputVersion.current && calorieVersion === workCalorieVersion.current) {
        setWorkCals(result.calories);
        setWorkSource('estimated');
        setReviewEnergy(false);
      }
    } catch (error) {
      if (session === estimateSessionRef.current) estimationFailed(error, 'workoutEstimate', 'text');
    } finally { estimateBusyRef.current = false; setEstimating(false); }
  };

  const handleAddMeal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sourceTab !== 'manual' || !mealName.trim() || mealCals === '' || !Number.isFinite(mealCals) || mealCals < 0 ||
      (!editingMealId && !barcodeReview && !portion && mealCals === 0) || savingMealRef.current || photoProcessing) return;
    if (hasMealMacroChanges && !mealMacroWriteAvailable.current) {
      setMealError('macroUnavailable');
      return;
    }
    const macros = mealMacrosFromDrafts(mealMacroReview.changes);
    if (!macros) {
      e.currentTarget.querySelector<HTMLInputElement>('.meal-macro-fields [aria-invalid="true"]')?.focus();
      return;
    }
    savingMealRef.current = true; setSavingMeal(true);
    setMealError('');
    let saveFailure: RecordWriteFailure | undefined;
    try {
      const draft = mealDraftRef.current ??= { id: editingMealId || generateUUID(), base: snapshotEntryRecord(currentRecord, profile.recordGeneration), upload: null };
      const base = reviewEntryBase(draft.base, currentRecord, profile.recordGeneration, () => window.confirm(entryText.changedDay));
      if (!base) return;
      draft.base = base;
      const oldMeal = base.meals.find(m => m.id === draft.id);
      if (editingMealId && !oldMeal) { toast.error(entryText.mealGone, recordErrorAppearance); return; }
      let uploadedPath: string | null = null;
      if (mealPhoto) {
        if (!draft.upload || draft.upload.blob !== mealPhoto) draft.upload = { blob: mealPhoto,
          path: `${profile.user_id}/${dateStr}/${draft.id}-${generateUUID()}.jpg`, attempted: false, uploaded: false };
        uploadedPath = await ensureMealPhotoUploaded(supabase.storage.from('meal-photos'), draft.upload);
      }
      if (hasMealMacroChanges && !mealMacroWriteAvailable.current) {
        setMealError('macroUnavailable');
        return;
      }
      const details = barcodeReview
        ? barcodeRecordNotes(language, barcodeReview, mealDetails, barcodeCorrections.current, mealCals, macros) : mealDetails;
      const meal: MealEntry = { ...oldMeal,
        ...withMacroSources(oldMeal, macros, mealMacroEditor.estimated, mealMacroEditor.edited),
        id: draft.id, name: mealName, type: mealType, calories: Number(mealCals),
        time: mealTime || (draft.fallbackTime ??= format(new Date(), 'HH:mm')), details,
        photo_path: uploadedPath || (mealPhotoRemoved ? null : oldMeal?.photo_path ?? null) };
      const estimated = mealEstimate?.contextKey === estimateContextKey && mealEstimate.calories === meal.calories
        && mealEstimate.inputVersion === mealInputVersion.current && mealEstimate.calorieVersion === mealCalorieVersion.current;
      const meals = oldMeal ? base.meals.map(m => m.id === draft.id ? meal : m) : [...base.meals, meal];
      if (!await onUpdateRecord(dateStr, { ...base, meals }, {
        feedback: 'contextual', onFailure: failure => { saveFailure = failure; },
      })) throw new Error('No se pudo guardar la comida.');
      resetForms(); setActiveTab(null);
      setEntryReceipt({ kind: 'meal', id: meal.id, date: dateStr, name: meal.name, calories: meal.calories,
        replacedPhoto: !!oldMeal?.photo_path && oldMeal.photo_path !== meal.photo_path,
        estimated, reclassifiedFrom: estimated && mealEstimate.category !== meal.type ? mealEstimate.category : undefined });
    } catch {
      // An ambiguous DB response may already reference the uploaded object.
      // Keep the same entry ID, payload, blob and path for explicit retry.
      setMealError(saveFailure ?? 'unconfirmed');
    } finally { savingMealRef.current = false; setSavingMeal(false); }
  };

  const startEditMeal = (m: MealEntry) => {
    entryChanged.current = false;
    mealDraftRef.current = { id: m.id, base: snapshotEntryRecord(currentRecord, profile.recordGeneration), upload: null };
    clearEstimates();
    setActiveTab(null);
    setMealError('');
    setEntryReceipt(null);
    setEditingMealId(m.id);
    setMealName(m.name);
    setMealSchedule({ type: m.type, time: m.time || format(new Date(), 'HH:mm'), manualType: true });
    setMealCals(m.calories);
    setMealMacroEditor({ baseline: mealMacroDraftsFromValues(language, m), estimated: {}, edited: {} });
    setMealDetails(m.details || '');
    setMealPhoto(null); setMealPhotoRemoved(false);
  };

  const handleAddWorkout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sourceTab !== 'manual' || !workActivity.trim() || !workDuration || workDuration < 1 || !Number.isInteger(workDuration)
      || workCals === '' || !Number.isInteger(workCals) || workCals < 0 || savingWorkoutRef.current) return;
    const distance = workDistance ? parseDecimalInput(workDistance) : undefined;
    if (distance !== undefined && (!Number.isFinite(distance) || distance < 0)) {
      toast.error(entryText.distanceError, recordErrorAppearance);
      return;
    }
    savingWorkoutRef.current = true;
    setSavingWorkout(true);
    try {
      const draft = workoutDraftRef.current ??= { id: editingWorkoutId || generateUUID(), base: snapshotEntryRecord(currentRecord, profile.recordGeneration) };
      const base = reviewEntryBase(draft.base, currentRecord, profile.recordGeneration, () => window.confirm(entryText.changedDay));
      if (!base) return;
      draft.base = base;
      const previous = base.workouts.find(w => w.id === draft.id);
      if (editingWorkoutId && !previous) { toast.error(entryText.workoutGone, recordErrorAppearance); return; }
      const workout: WorkoutEntry = { ...previous, id: draft.id, activity: workActivity, duration: workDuration, calories: workCals,
        ...(workSource || workIntensity || selectedWorkCategory || previous?.workoutMeta ?
          { workoutMeta: { intensity: workIntensity, source: workSource, category: selectedWorkCategory } } : {}),
        muscles: previous?.muscles ?? [], details: workDetails, distance, pace: workPace || undefined, time: workTime || (draft.fallbackTime ??= format(new Date(), 'HH:mm')) };
      const workouts = previous ? base.workouts.map(w => w.id === draft.id ? workout : w) : [...base.workouts, workout];
      if (!await onUpdateRecord(dateStr, { ...base, workouts }, { feedback: 'contextual' })) throw new Error('Guardado no confirmado');
      resetForms(); setActiveTab(null);
      setEntryReceipt({ kind: 'workout', id: workout.id, date: dateStr, name: workout.activity,
        duration: workout.duration, calories: workout.calories,
        estimated: workSource === 'estimated' });
    } catch {
      toast.error(entryText.workoutSaveError, recordErrorAppearance);
    } finally {
      savingWorkoutRef.current = false;
      setSavingWorkout(false);
    }
  };

  const startEditWorkout = (w: WorkoutEntry) => {
    entryChanged.current = false;
    workoutDraftRef.current = { id: w.id, base: snapshotEntryRecord(currentRecord, profile.recordGeneration) };
    clearEstimates();
    setWorkCategory(w.workoutMeta?.category ?? exactWorkoutCategory(w.activity ?? ''));
    setWorkIntensity(w.workoutMeta?.intensity ?? null);
    setWorkSource(w.workoutMeta?.source ?? null);
    setActiveTab(null);
    setEditingWorkoutId(w.id);
    setWorkActivity(w.activity ?? '');
    setWorkDuration(w.duration ?? '');
    setWorkCals(w.calories ?? '');
    setWorkDetails(w.details || '');
    setWorkDistance(w.distance == null ? '' : formatDecimalInput(language, w.distance));
    setWorkPace(w.pace || '');
    setWorkTime(w.time || format(new Date(), 'HH:mm'));
  };

  const entryDate = <p className="entry-date-context">{entryText.date} <time dateTime={dateStr}>{(portion || reused) && dateStr === today ? quick.today + ' · ' : ''}{panelSubtitle}</time></p>;
  const mealPhotoPath = mealPhotoRemoved ? null : currentRecord.meals.find(m => m.id === editingMealId)?.photo_path;
  const mealPhotoControls = <MealPhotoPicker language={language} blob={mealPhoto}
    path={mealPhotoPath}
    onChange={blob => { reviseEstimate('mealInput'); setMealPhoto(blob); setMealPhotoRemoved(false); }}
    onRemove={() => { reviseEstimate('mealInput'); setMealPhoto(null); setMealPhotoRemoved(true); }} onBusyChange={setPhotoProcessing} />;
  const estimateNotice = commercialIssue ? <CommercialNotice issue={commercialIssue} language={language}
    dismiss={() => setCommercialIssue(null)} /> : (estimateFailure || !!deadline) && <p role="status" className="entry-estimate-notice text-sm">
    {estimateFailure && estimateText[estimateFailure.key]} {!!deadline && interpolate(estimateText.retryAt, { time: new Date(deadline).toLocaleTimeString(languageTags[language]) })} {estimateText.manual}
  </p>;
  const renderTimeField = (id: string, value: string, setTime: (time: string) => void, required = false) => (
    <div className="entry-field entry-time">
      <label className="entry-field-label" htmlFor={id}>{entryText.time}</label>
      <div className="entry-time-row">
        <input id={id} type="time" required={required} value={value} onChange={event => setTime(event.target.value)} />
        <button type="button" className="entry-time-now" aria-label={entryText.useNow} title={entryText.currentTime}
          onClick={() => { markEntryChanged(); setTime(format(new Date(), 'HH:mm')); }}>{entryText.now}</button>
      </div>
    </div>
  );

  const mealMacroControls = <>
    {mealMacrosWritable || hasMealMacroChanges ? <MealMacroFields language={language} drafts={mealMacroReview.visible}
      onChange={changeMealMacro} disabled={!mealMacrosWritable || savingMeal || photoProcessing} /> : null}
    {!mealMacrosWritable ? <MealMacroWriteNotice language={language} pending={hasMealMacroChanges} /> : null}
  </>;
  const mealErrorMessage = mealError === 'macroUnavailable' ? mealMacrosCopy[language].writePaused
    : mealError === 'unconfirmed' ? entryText.mealSaveError : mealError ? recordFailureLabel(language, mealError) : '';
  const mealEstimateControls = <div className="entry-ai-controls flex flex-col gap-1">
    <button type="button" disabled={estimating || estimationBlocked || (isNativePhotoFlow && photoProcessing)} onClick={() => void handleEstimateMeal()}
      className="entry-ai-action min-h-11 self-start px-4 rounded-[var(--radius-control)] border border-[#f5a064]/50 text-[#b85b22] dark:text-[#f5a064] disabled:opacity-50">
      <Sparkle className="entry-ai-icon" size={18} aria-hidden="true" />
      {estimating ? estimateText.estimating : estimateFailure && !estimationBlocked ? estimateText.retry : estimateText.run}
    </button>
    {estimateNotice}
    {mealEstimate?.contextKey === estimateContextKey && <EntryEstimateResult language={language} estimate={mealEstimate} showMacros={mealMacrosWritable} calories={mealCals} adjusted={mealEstimate.calorieVersion !== estimateVersions.mealCalories}
      outdated={mealEstimate.inputVersion !== estimateVersions.mealInput}
      reclassifiedFrom={mealEstimate.category !== mealType ? mealEstimate.category : undefined} />}
  </div>;
  const favoriteChanged = workFavorite && library.index.get(workFavorite.key)?.id !== workFavorite.id;
  const updateExercise = async (form: HTMLFormElement | null) => {
    if (!workFavorite || favoriteChanged || !form?.reportValidity() || !workActivity.trim() || !workDuration || workCals === '') return;
    const distance = workDistance ? parseDecimalInput(workDistance) : null;
    if (distance !== null && (!Number.isFinite(distance) || distance < 0)) {
      toast.error(entryText.distanceError, recordErrorAppearance);
      return;
    }
    const template = { activity: workActivity.trim(), duration: workDuration, calories: workCals, distance,
      pace: workPace.trim() || null, meta: { intensity: workIntensity, source: workSource, category: selectedWorkCategory } };
    const { id } = workFavorite;
    if (window.confirm(exercise.confirm) && await library.change(id, template)) {
      setWorkFavorite(previous => previous?.id === id ? { id, key: exerciseKey(template) } : previous);
    }
  };
  const workOptions = <div className="quick-work-options">
    <div role="group" aria-label={exercise.duration}>
      {[15,30,45,60].map(value => <button type="button" key={value} aria-pressed={workDuration === value}
        onClick={() => changeDuration(value)}>{value} min</button>)}
    </div>
    <span className="entry-field-label">{exercise.intensity} <span>· {exercise.optional}</span></span>
    <div role="group" aria-label={exercise.intensity}>
      {(['low','moderate','high'] as const).map(value => <button type="button" key={value} aria-pressed={workIntensity === value}
        onClick={() => { changeWorkoutInput(); setWorkIntensity(workIntensity === value ? null : value); }}>{exercise[value]}</button>)}
    </div>
    <div className="quick-energy" aria-live="polite">
      {reviewEnergy ? exercise.review : workCals === '' ? (reused || editingWorkoutId ? exercise.noEnergy : null) : <>
        {reused && reference && !workEstimate && exercise.reference + ' · '}
        {workSource === 'manual' || workSource === 'external' ?
          <button type="button" title={exercise.external} aria-label={exercise.manualValue + ' ⇄ ' + exercise.external} aria-pressed={workSource === 'external'} onClick={() => {
            reviseEstimate('workCalories');
            setReference(false);
            setWorkSource(workSource === 'external' ? 'manual' : 'external');
          }}>{workSource === 'external' ? exercise.external : exercise.manualValue} ⇄</button> :
          workSource === 'estimated' ? exercise.estimated : exercise.unknown}
      </>}
    </div>
  </div>;

  const workEstimateControls = <div className="entry-ai-controls flex flex-col gap-1">
    <button type="button" disabled={estimating || estimationBlocked} onClick={() => void handleEstimateWorkout()}
      className="entry-ai-action min-h-11 self-start px-4 rounded-[var(--radius-control)] border border-[#f5a064]/50 text-[#b85b22] dark:text-[#f5a064] disabled:opacity-50">
      <Sparkle className="entry-ai-icon" size={18} aria-hidden="true" />
      {estimating ? estimateText.estimatingWorkout : estimateFailure && !estimationBlocked ? estimateText.retry : estimateText.run}
    </button>
    {estimateNotice}
    {workEstimate?.contextKey === estimateContextKey && <EntryEstimateResult language={language} estimate={workEstimate} calories={workCals} adjusted={workEstimate.calorieVersion !== estimateVersions.workCalories}
      outdated={workEstimate.inputVersion !== estimateVersions.workInput} />}
  </div>;

  const workCategoryControls = <div className="entry-activity-chips flex flex-wrap gap-2" role="group" aria-label={entryText.workoutType}>
    {workoutCategories.map(category => <button key={category} type="button" aria-pressed={selectedWorkCategory === category}
      onClick={() => selectWorkCategory(category)}
      className={`text-xs px-3 py-1.5 rounded-full border transition-colors ${selectedWorkCategory === category ? 'bg-orange-600 border-orange-500 text-white' : 'bg-slate-100 dark:bg-[#0f141c] border-slate-200 dark:border-gray-800 text-slate-500 dark:text-gray-400 hover:text-white'}`}>
      {workoutActivityLabel(language, category)}
    </button>)}
  </div>;

  return (
    <div className="daily-panel flex flex-col gap-6 w-full" data-period={isGroup ? 'group' : 'day'}>
      {discard && <DiscardDraftDialog language={language} context="home" onKeep={() => setDiscard(null)} onDiscard={() => { setDiscard(null); discard(); }} />}
      <div className="daily-heading flex justify-between items-end border-b border-slate-200 dark:border-gray-800 pb-2">
        <h3 className="text-2xl font-bold text-slate-900 dark:text-white">{panelTitle}</h3>
        <span className="text-slate-500 dark:text-gray-400">{isGroup ? panelSubtitle : <time dateTime={dateStr}>{panelSubtitle}</time>}</span>
      </div>

      <div className="daily-summary">
        <section className="energy-card fitness-score" aria-label={isGroup ? energyCopy.total : energyCopy.summary}
          data-provisional={provisionalBalance} data-energy-state={isGroup ? 'period' : noDailyEnergy ? 'empty' : provisionalBalance ? 'partial' : 'recorded'}>
          <div className="fitness-readout">
            <h4>{isGroup ? energyCopy.total : provisionalBalance ? energyCopy.provisional : energyCopy.balance}</h4>
            <div className="energy-number">
              {noDailyEnergy ? energyCopy.noEnergy : provisionalBalance ? (incomplete ? energyCopy.noData : energyCopy.withoutMeals) : balance === null ? energyCopy.noData : <><span className="fit-balance-text" data-balance-tone={balanceTone}>{signed(balance)}</span><small> kcal</small></>}
            </div>
            {noDailyEnergy && <p className="energy-qualifier">{energyCopy.emptyHint}</p>}
            {!noDailyEnergy && !provisionalBalance && <p className="energy-qualifier">{isGroup
              ? (language === 'en' ? 'Only days with meals are compared.' : 'Solo se comparan días con comidas.')
              : `${translatePlural(language, currentRecord.meals.length, energyCopy.mealCount)} · ${energyCopy.dayBasis}`}</p>}
            {isGroup && classifiedBalance !== null && <p>{interpolate(energyCopy.average, { value: signed(classifiedBalance) })}</p>}
          </div>
          {!noDailyEnergy && <dl className="energy-metrics fitness-comparison" aria-label={provisionalBalance ? energyCopy.expenditure : energyCopy.comparison}>
            {energyRows.filter(row => row.known).map(({ key, label, value }) => <div key={key} className="fitness-channel">
              <dt>{label}</dt>
              <dd><span>{displayNumber(value)}</span> <small>kcal</small></dd>
              {!provisionalBalance && <dd className="fitness-track" aria-hidden="true"><span style={{ width: `${100 * Math.max(0, value) / scaleMax}%` }} /></dd>}
            </div>)}
          </dl>}
          {dailyTarget !== null && <p className="energy-qualifier daily-target">
            <span>{remaining === 0 && !incomplete
              ? (en ? 'Daily target reached' : 'Objetivo diario alcanzado')
              : (en ? 'Daily target' : 'Objetivo diario')} · <bdi>{displayNumber(dailyTarget)} kcal</bdi></span>
            {!incomplete && remaining !== null && remaining !== 0 && <span>{' '}
              {remaining > 0 && dateStr === today
                ? <>{en ? 'Remaining' : 'Restantes'} <bdi>{displayNumber(remaining)} kcal</bdi></>
                : <><bdi>{displayNumber(Math.abs(remaining))} kcal</bdi> {remaining < 0
                  ? (en ? 'above target' : 'por encima del objetivo')
                  : (en ? 'below target' : 'por debajo del objetivo')}</>}
            </span>}
          </p>}
          {!isGroup && <details className="energy-breakdown fitness-breakdown">
            <summary aria-label={energyCopy.breakdown}>
              {!noDailyEnergy && !provisionalBalance && <span className="fitness-scale-note" aria-hidden="true">{energyCopy.scale}</span>}
              <span className="fitness-breakdown-label">{energyCopy.breakdown} <CaretRight size={15} aria-hidden="true" /></span>
            </summary>
            <div className="fitness-breakdown-body">
              <p className="energy-coverage">{translatePlural(language, currentRecord.meals.length, energyCopy.mealCount)} · {translatePlural(language, currentRecord.workouts.length, energyCopy.workoutCount)}<span>{energyCopy.basedOnLogs}</span></p>
              {noDailyEnergy && <p>{energyCopy.basalOnly}</p>}
              {!noDailyEnergy && !provisionalBalance && <p>{energyCopy.sameScale}</p>}
              <dl className="fitness-breakdown-values">
                <div><dt>{energyCopy.intake}</dt><dd>{incomplete ? energyCopy.noData : noDailyEnergy || provisionalBalance ? energyCopy.noIntake : `${displayNumber(ingested)} kcal`}</dd></div>
                <div><dt>{energyCopy.expenditure}</dt><dd>{displayNumber(expenditure)} kcal</dd></div>
              </dl>
              <div>{energyCopy.bmr}: {displayNumber(energy.rest)} kcal</div>
              <div>{energyCopy.steps}: {displayNumber(energy.steps)} kcal</div>
              <div>{energyCopy.exercise}: {displayNumber(energy.workouts)} kcal</div>
              {!noDailyEnergy && !provisionalBalance && <p className="fitness-balance-category">{balanceLabel}</p>}
            </div>
          </details>}
          {!isGroup && currentRecord.meals.length > 0 &&
            <MealMacroReadout language={language} meals={currentRecord.meals} daily targets={targets} />}
          {isGroup && <p className="fitness-scale-note">{energyCopy.scale}</p>}
          {isGroup && <p className="fitness-period-days">{translatePlural(language, summary.days, energyCopy.days)} {balanceLabel}</p>}
        </section>
      </div>

      {habitReview && habitReview.dateStr === dateStr && <EntryFormShell language={language} fitness title={habitCopy.reviewTitle} desktopModal onClose={() => setHabitReview(null)}>
        <div className="habit-review p-5 text-slate-900 dark:text-white">
          <p className="text-sm text-slate-600 dark:text-gray-300">{habit.failure && recordFailureLabel(language, habit.failure)}</p>
          <p className="mt-2 text-sm font-medium">{panelSubtitle} · {habitCopy.stepsAndWater}</p>
          <dl className="habit-review-values mt-4 grid gap-3">
            {(['steps', 'water'] as const).map(field => <div key={field} className="rounded-xl border border-slate-200 dark:border-gray-700 p-3">
              <dt className="text-sm font-semibold">{habitCopy[field]}</dt>
              <dd className="mt-1 text-sm text-slate-500 dark:text-gray-400">{interpolate(habitCopy.savedAmount, { value: displayNumber(habitReview[field]) })}{field === 'water' ? ' ml' : ''}</dd>
              <dd className="mt-1 text-sm">{interpolate(habitCopy.draftAmount, { value: displayNumber(habit[field]) })}{field === 'water' ? ' ml' : ''}</dd>
            </div>)}
          </dl>
          <p className="mt-4 text-xs text-slate-500 dark:text-gray-400">{habitCopy.reviewNotice}</p>
          <div className="habit-review-actions mt-5 grid gap-2">
            <button type="button" className="habit-review-apply" onClick={() => {
              if (habitController.review(dateStr, habitReview)) setHabitReview(null);
              else setHabitReview(snapshotEntryRecord(currentRecord, profile.recordGeneration));
            }}>{habitCopy.applyReviewed}</button>
            <button type="button" className="habit-feedback-action" onClick={() => setHabitReview(null)}>{habitCopy.keepDraft}</button>
            <button type="button" className="habit-feedback-action" onClick={() => { habitController.discard(dateStr); setHabitReview(null); }}>{habitCopy.discard}</button>
          </div>
        </div>
      </EntryFormShell>}

      {!isGroup && (
        <div className="daily-journal" data-record-count={totalEntries}>
        <div className="daily-entry flex flex-col gap-4">
          {/* Action Buttons */}
          <div className="daily-quick-actions">
            <button 
              onClick={() => openEntry('comida')}
              aria-describedby={dayContextId}
              aria-pressed={activeTab === 'comida'}
              type="button"
            >
              {entryText.addMeal}
            </button>
            <button 
              onClick={() => openEntry('entrenamiento')}
              aria-describedby={dayContextId}
              aria-pressed={activeTab === 'entrenamiento'}
              type="button"
            >
              {entryText.addWorkout}
            </button>

          </div>

          {/* Forms Area */}
        {activeTab === 'comida' && (
            <EntryFormShell language={language} fitness dailyEditor liquidGlass dateContext={entryDate}
              title={entryText.addMeal} onClose={closeEntry}>
              {lookingUpBarcode ? <BarcodeMealEntry key={estimateContextKey} language={language} owner={profile.user_id || profile.id}
                initialReview={barcodeReview} onBack={backFromBarcode} onReview={applyBarcodeReview} /> :
              <form onChangeCapture={() => { if (sourceTab === 'manual') markEntryChanged(); }} onSubmit={handleAddMeal} aria-busy={savingMeal || photoProcessing} className="entry-form bg-white dark:bg-[#161b22] border border-slate-200 dark:border-gray-800 p-4 rounded-xl flex flex-col gap-4 animate-in fade-in slide-in-from-top-2">
                <div ref={entryContent} className="entry-form-content entry-fields-grid entry-meal-fields">
                  <CaloriGlassSelector<MealTab> label={quick.source} className="quick-tabs"
                    options={(['manual','recent','favorites'] as const).map(value => ({ value, label: quick[value] }))}
                    value={sourceTab} onChange={value => {
                      if (!savingMeal && !estimating && !photoProcessing) setSourceTab(value);
                    }} />
                  {sourceTab !== 'manual' ? <MealLibrary key={sourceTab} language={language} tab={sourceTab}
                    records={records ?? profile.records} today={today} owner={profile.user_id} favorites={favorites}
                    pick={reuse} manual={() => setSourceTab('manual')} /> : <>
                  {portion && <div className="quick-portions">
                    <p>{quick.basis}</p>
                    <CaloriGlassSelector<Portion> label={quick.portions} value={portion.amount} onChange={changePortion}
                      options={portions.map(value => ({ value, label: portionLabels[value] }))} />
                  </div>}
                  {nutritionNotice && <p className="quick-notice" role="status">{quick[nutritionNotice]}</p>}
                  {barcodeReview ? <div className="barcode-review-summary" ref={barcodeReviewNotice} tabIndex={-1}>
                    {barcodePortionText ? <strong>{barcodePortionText}</strong> : null}
                    <p className="barcode-feedback">{barcodeText.reviewed}</p>
                    <div className="barcode-attribution">
                      <BarcodeSource language={language} product={barcodeReview.product} />
                      {barcodeReview.amount ? <button type="button" className="barcode-secondary"
                        onClick={() => setLookingUpBarcode(true)} disabled={savingMeal || photoProcessing || estimating}>
                        {barcodeText.editAmount}
                      </button> : null}
                    </div>
                  </div> : <button ref={barcodeTrigger} type="button" data-testid="barcode-entry"
                    className="barcode-entry-trigger" disabled={savingMeal || photoProcessing || estimating}
                    onClick={() => setLookingUpBarcode(true)}>
                    <Barcode size={22} aria-hidden="true" /> {barcodeText.trigger}
                  </button>}
                  <div className="entry-field entry-description">
                    <label className="entry-field-label" htmlFor="add-meal-description">{entryText.description}</label>
                    <AutoResizeTextarea id="add-meal-description"
                      required
                      inputMode="text"
                      placeholder={entryText.descriptionHint}
                      value={mealName} onChange={e => {
                        if (portion && e.target.value !== mealName) {
                          if (!window.confirm(quick.reset)) return;
                          setPortion(undefined);
                          setMealCals('');
                          setMealMacroEditor({ baseline: {}, estimated: {}, edited: {} });
                          setNutritionNotice('changed');
                          clearEstimates();
                        }
                        reviseEstimate('mealInput');
                        setMealName(e.target.value);
                      }}
                      className="flex-1 bg-slate-100 text-slate-900 dark:bg-[#0d1117] dark:text-white border border-slate-200 dark:border-gray-800 rounded-md px-3 py-2 text-sm focus:outline-none focus:border-blue-500"
                    />
                  </div>
                  <div className="entry-field entry-type">
                    <label className="entry-field-label" htmlFor="add-meal-type">{entryText.mealType}</label>
                    <select id="add-meal-type"
                      value={mealType} onChange={e => selectMealType(e.target.value as MealType)}
                      className="bg-slate-100 text-slate-900 dark:bg-[#0d1117] dark:text-white border border-slate-200 dark:border-gray-800 rounded-md px-3 py-2 text-sm focus:outline-none focus:border-blue-500"
                    >
                      {mealTypes.map(type => <option key={type} value={type}>{mealTypeLabel(language, type)}</option>)}
                    </select>
                  </div>
                  <div className="fitness-field-pair fitness-meal-pair">
                    <div className="entry-field entry-calories">
                      <label className="entry-field-label" htmlFor="add-meal-calories">{entryText.calories}</label>
                      <div className="entry-unit-control">
                        <input id="add-meal-calories"
                          aria-describedby="add-meal-kcal" required
                          type="number" inputMode="numeric" pattern="[0-9]*" min="0" placeholder="Kcal"
                          value={mealCals} onChange={e => {
                            if (barcodeReview) barcodeCorrections.current.add('calories');
                            reviseEstimate('mealCalories');
                            setMealCals(e.target.value === '' ? '' : Number(e.target.value));
                          }}
                          className="w-24 bg-slate-100 text-slate-900 dark:bg-[#0d1117] dark:text-white border border-slate-200 dark:border-gray-800 rounded-md px-3 py-2 text-sm focus:outline-none focus:border-blue-500"
                        />
                        <span id="add-meal-kcal" className="entry-unit">kcal</span>
                      </div>
                    </div>
                    {renderTimeField("add-meal-time", mealTime, changeMealTime, true)}
                  </div>
                  <div className="entry-photo-section">
                    <p className="entry-photo-hint">{entryText.photoHint}</p>
                    {mealPhotoControls}
                  </div>
                  {mealEstimateControls}
                  {mealMacroControls}
                  <details className="fitness-extras">
                    <summary>{entryText.notes} <span>{entryText.optionalNotes}</span></summary>
                    <div className="fitness-extra-fields">
                      <div className="entry-field entry-notes">
                        <label className="entry-field-label" htmlFor="add-meal-notes">{entryText.notes} <span>· {entryText.optional}</span></label>
                        <AutoResizeTextarea id="add-meal-notes"
                          placeholder={entryText.notesHint}
                          value={mealDetails}
                          onChange={e => { reviseEstimate('mealInput'); setMealDetails(e.target.value); }}
                          className="flex-1 min-w-[200px] bg-slate-100 text-slate-900 dark:bg-[#0d1117] dark:text-white border border-slate-200 dark:border-gray-800 rounded-md px-3 py-2 text-sm focus:outline-none focus:border-blue-500"
                        />
                      </div>
                    </div>
                  </details>
                  {favoriteSource && <div className="quick-update">
                    <button type="button" disabled={favorites.busy || savingMeal || estimating ||
                      favorites.index.get(favoriteSource.key)?.id !== favoriteSource.id} onClick={updateFavorite}>{quick.edit}</button>
                    <FavoriteNotice favorites={favorites} language={language} />
                  </div>}
                  </>}
                </div>
                {sourceTab === 'manual' && mealErrorMessage && <p className="meal-write-error" role="alert">{mealErrorMessage}</p>}
                <div className="entry-form-footer">
                  <button type="button" className="entry-cancel" disabled={savingMeal || photoBlocksClose} onClick={closeEntry}>{entryText.cancel}</button>
                  {sourceTab === 'manual' && <button type="submit" disabled={savingMeal || photoProcessing} className="entry-save">
                    <Check weight="bold" /> {savingMeal ? entryText.saving : photoProcessing ? entryText.preparingPhoto : entryText.saveMeal}
                  </button>}
                </div>
              </form>}
            </EntryFormShell>
        )}

        {activeTab === 'entrenamiento' && (
            <EntryFormShell language={language} fitness dailyEditor liquidGlass dateContext={entryDate} title={entryText.addWorkout} onClose={closeEntry}>
              <form onChangeCapture={() => { if (sourceTab === 'manual') markEntryChanged(); }} onSubmit={handleAddWorkout} aria-busy={savingWorkout} className="entry-form bg-white dark:bg-[#161b22] border border-slate-200 dark:border-gray-800 p-4 rounded-xl flex flex-col gap-4 animate-in fade-in slide-in-from-top-2">
                <div ref={entryContent} className="entry-form-content entry-fields-grid entry-workout-fields">
                  <CaloriGlassSelector<MealTab> label={exercise.selector} className="quick-tabs"
                    options={(['manual','recent','favorites'] as const).map(value => ({ value, label: exercise[value] }))}
                    value={sourceTab} onChange={value => { if (!savingWorkout && !estimating) setSourceTab(value); }} />
                  {sourceTab !== 'manual' ? <ExerciseLibrary key={sourceTab} language={language} tab={sourceTab}
                    records={records ?? profile.records} today={today} favorites={library} pick={reuseExercise}
                    manual={() => setSourceTab('manual')} /> : <>
                  <div className="entry-field entry-description entry-activity">
                    <label className="entry-field-label" htmlFor="add-workout-activity">{entryText.activity}</label>
                    <AutoResizeTextarea id="add-workout-activity"
                      required
                      inputMode="text"
                      placeholder={entryText.activityHint}
                      value={workCategory && workActivity === workCategory ? workoutActivityLabel(language, workActivity) : workActivity} onChange={e => { changeActivity(e.target.value); }}
                      className="flex-1 min-w-[150px] bg-slate-100 text-slate-900 dark:bg-[#0d1117] dark:text-white border border-slate-200 dark:border-gray-800 rounded-md px-3 py-2 text-sm focus:outline-none focus:border-orange-500"
                    />
                  </div>
                  {workCategoryControls}
                  <div className="fitness-field-pair">
                    <div className="entry-field entry-duration">
                      <label className="entry-field-label" htmlFor="add-workout-duration">{entryText.duration}</label>
                      <div className="entry-unit-control">
                        <input id="add-workout-duration"
                          required
                          type="number" inputMode="numeric" pattern="[0-9]*" min="1" placeholder={entryText.minutes}
                          value={workDuration} onChange={e => { changeDuration(e.target.value === '' ? '' : Number(e.target.value)); }}
                          className="w-24 flex-shrink-0 bg-slate-100 text-slate-900 dark:bg-[#0d1117] dark:text-white border border-slate-200 dark:border-gray-800 rounded-md px-3 py-2 text-sm focus:outline-none focus:border-orange-500"
                        />
                        <span className="entry-unit" aria-hidden="true">min</span></div>
                    </div>
                    <div className="entry-field entry-calories">
                      <label className="entry-field-label" htmlFor="add-workout-calories">{entryText.calories}</label>
                      <div className="entry-unit-control">
                        <input id="add-workout-calories"
                          aria-describedby="add-workout-kcal" required
                          type="number" inputMode="numeric" pattern="[0-9]*" min="0" placeholder="Kcal"
                          value={workCals} onChange={e => { changeCalories(e.target.value); }}
                          className="w-24 flex-shrink-0 bg-slate-100 text-slate-900 dark:bg-[#0d1117] dark:text-white border border-slate-200 dark:border-gray-800 rounded-md px-3 py-2 text-sm focus:outline-none focus:border-orange-500"
                        />
                        <span id="add-workout-kcal" className="entry-unit">kcal</span>
                      </div>
                    </div>
                  </div>
                  {workOptions}
                  {renderTimeField("add-workout-time", workTime, setWorkTime, true)}
                  {workEstimateControls}
                  {(workDistance || workPace || (selectedWorkCategory !== null && ['Correr', 'Natación', 'Caminata'].includes(selectedWorkCategory))) && (<div className="entry-workout-metrics flex gap-4">
                    <div className="entry-field entry-distance">
                      <label className="entry-field-label" htmlFor="add-workout-distance">{entryText.distance} <span className="sr-only">(km)</span></label>
                      <div className="entry-unit-control">
                        <input id="add-workout-distance"
                          type="text" inputMode="decimal" placeholder={entryText.optional}
                          value={workDistance} onChange={e => { changeWorkoutInput(); setWorkDistance(e.target.value); }}
                          className="flex-1 bg-slate-100 text-slate-900 dark:bg-[#0d1117] dark:text-white border border-slate-200 dark:border-gray-800 rounded-md px-3 py-2 text-sm focus:outline-none focus:border-orange-500 min-w-0"
                        />
                        <span className="entry-unit" aria-hidden="true">km</span>
                      </div>
                    </div>
                    <div className="entry-field entry-pace">
                      <label className="entry-field-label" htmlFor="add-workout-pace">{entryText.pace}</label>
                      <input id="add-workout-pace"
                        type="text" placeholder={entryText.paceHint}
                        value={workPace} onChange={e => { changeWorkoutInput(); setWorkPace(e.target.value); }}
                        className="flex-1 bg-slate-100 text-slate-900 dark:bg-[#0d1117] dark:text-white border border-slate-200 dark:border-gray-800 rounded-md px-3 py-2 text-sm focus:outline-none focus:border-orange-500 min-w-0"
                      />
                    </div>
                  </div>)}
                  <div className="entry-field entry-notes">
                    <label className="entry-field-label" htmlFor="add-workout-notes">{selectedWorkCategory === 'Gimnasio' ? entryText.routine : entryText.notes} <span>· {entryText.optional}</span></label>
                    <AutoResizeTextarea id="add-workout-notes"
                      placeholder={selectedWorkCategory === 'Gimnasio' ? entryText.routineHint : entryText.notesHint}
                      value={workDetails}
                      onChange={e => { changeWorkoutInput(true); setWorkDetails(e.target.value); }}
                      className="flex-1 w-full bg-slate-100 text-slate-900 dark:bg-[#0d1117] dark:text-white border border-slate-200 dark:border-gray-800 rounded-md px-3 py-2 text-sm focus:outline-none focus:border-orange-500 min-w-[200px]"
                    />
                  </div>

                  {workFavorite && <div className="quick-update">
                    <button type="button" disabled={library.busy || savingWorkout || estimating || favoriteChanged}
                      onClick={event => void updateExercise(event.currentTarget.form)}>{exercise.edit}</button>
                    {favoriteChanged && !library.busy && <p role="alert">{exercise.stale}</p>}
                    <ExerciseNotice favorites={library} language={language} />
                  </div>}
                  </>}
                </div>
                <div className="entry-form-footer">
                  <button type="button" className="entry-cancel" disabled={savingWorkout} onClick={closeEntry}>{entryText.cancel}</button>
                  {sourceTab === 'manual' && <button type="submit" disabled={savingWorkout} className="entry-save">
                    <Check weight="bold" /> {savingWorkout ? entryText.saving : entryText.saveWorkout}
                  </button>}
                </div>
              </form>
            </EntryFormShell>
        )}

        </div>
          <section className="daily-habits-block" aria-label={habitCopy.accessible}>
            <div className="daily-habits-heading">
              <h4>{habitCopy.label}</h4>
              <span className="habit-status" role="status" aria-atomic="true">
                {habitIsSaving ? <span data-state="saving">{habitCopy.saving}</span>
                  : habitIsEditing ? <span data-state="editing">{habitCopy.editing}</span>
                  : habit.status === 'saved' && habit.confirmation && <HabitSaveConfirmation
                    key={`${profile.id}:${dateStr}:${habit.confirmation.id}`} confirmedAt={habit.confirmation.confirmedAt} label={habitCopy.saved} />}
              </span>
              <time dateTime={dateStr}>{dateStr === today ? copy.today : panelSubtitle}</time>
            </div>
          <div className="daily-habits" data-needs-room={Math.max(localWater, habit.steps, currentRecord.weight ?? 0) >= 1_000_000 || undefined}>
            <div className="habit-card">
              <div className="habit-reading">
                <div className="habit-header">
                  <Drop size={16} aria-hidden="true" />
                  <span className="habit-label">{habitCopy.water}</span>
                </div>
                <div className="habit-metric">
                  <button type="button"
                    className="habit-value"
                    onClick={event => openCounter('water', event.currentTarget)}
                    title={habitCopy.editAmount}
                    aria-label={habitCopy.editWater}
                    aria-description={`${displayNumber(localWater)} ml`}
                  >
                    {displayNumber(localWater)} <small className="habit-unit">ml</small>
                  </button>
                </div>
              </div>
              <div className="habit-controls">
                <button type="button" onClick={() => adjust('water', -250)} aria-label={habitCopy.decreaseWater}>−250</button>
                <button type="button" onClick={() => adjust('water', 250)} disabled={!validCounter(habit.water + 250)} aria-label={habitCopy.increaseWater}>+250</button>
              </div>
            </div>

            <div className="habit-card">
              <div className="habit-reading">
                <div className="habit-header">
                  <Sneaker size={16} aria-hidden="true" />
                  <span className="habit-label">{habitCopy.steps}</span>
                </div>
                <div className="habit-metric">
                  <button type="button"
                    className="habit-value"
                    onClick={event => openCounter('steps', event.currentTarget)}
                    title={habitCopy.editSteps}
                    aria-label={habitCopy.editStepTotal}
                    aria-description={translatePlural(language, habit.steps, habitCopy.stepCount)}
                  >
                    {displayNumber(habit.steps)}
                  </button>
                </div>
              </div>
              <div className="habit-controls">
                <button type="button" onClick={() => adjust('steps', -500)} aria-label={habitCopy.decreaseSteps}>−500</button>
                <button type="button" onClick={() => adjust('steps', 500)} disabled={!validCounter(habit.steps + 500)} aria-label={habitCopy.increaseSteps}>+500</button>
              </div>
            </div>

            <div className="habit-card">
              <div className="habit-reading">
                <div className="habit-header">
                  <Scales size={16} aria-hidden="true" />
                  <span className="habit-label">{habitCopy.weight}</span>
                </div>
                <div className="habit-metric">
                  <span>
                    {currentRecord.weight ? displayNumber(currentRecord.weight) : '—'}
                  </span>
                  <span className="habit-unit">kg</span>
                </div>
              </div>
              <button type="button" className="habit-edit" disabled={habit.status === 'conflict' || habit.status === 'unconfirmed'}
                onClick={event => {
                  setEntryReceipt(null);
                  habitOpener.current = event.currentTarget;
                  entryChanged.current = false;
                  setWeightInvalid(false);
                  setEditWeightVal(currentRecord.weight ? formatDecimalInput(language, currentRecord.weight) : '');
                  weightDraftBaseRef.current = snapshotEntryRecord(currentRecord, profile.recordGeneration);
                  setWeightDate(dateStr);
                }} aria-label={currentRecord.weight ? habitCopy.editWeight : undefined}>{currentRecord.weight ? recordCopy.edit : habitCopy.logWeight}</button>
            </div>
          </div>
            {habit.undoConflict && <p className="habit-feedback" role="alert">{habitCopy.undoConflict}</p>}
            {(habit.status === 'conflict' || habit.status === 'unconfirmed') && <div className="habit-feedback flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-gray-300"
              role="alert" aria-atomic="true">
              <span>{habit.status === 'conflict' ? habitCopy.conflict : habitCopy.unconfirmed}</span>
              {habit.status === 'unconfirmed' && <button type="button" className="habit-feedback-action"
                onClick={() => habitController.retry(dateStr)}>{habitCopy.retry}</button>}
              {habit.status === 'conflict' && <button type="button" className="habit-feedback-action"
                onClick={() => setHabitReview(snapshotEntryRecord(currentRecord, profile.recordGeneration))}>{habitCopy.review}</button>}
              <p className="w-full">{habit.failure && recordFailureLabel(language, habit.failure)}</p>
            </div>}
          </section>

        {/* Registros en orden cronológico */}
        <div className={`daily-logs ${totalEntries === 0 ? 'daily-logs--empty' : ''}`}>
          <div className="daily-logs-heading">
            <h4 id="fitness-daily-entries" ref={element => { recordsHeading.current = element; onRecordsHeadingReady?.(element); }} tabIndex={-1} aria-describedby={dayContextId} className="font-bold text-slate-900 dark:text-white">{recordCopy.heading}</h4>
            {totalEntries > 0 && <span className="fitness-entry-count">{translatePlural(language, totalEntries, recordCopy.count)}</span>}
            <time id={dayContextId} dateTime={dateStr} className="daily-active-date">
              {dateStr === today ? `${copy.today} · ` : ''}{panelSubtitle}
            </time>
            {props.onReturnToHistory && <button type="button" className="history-record-return" onClick={event => {
              event.stopPropagation(); props.onReturnToHistory?.();
            }}>{recordCopy.returnToHistory}</button>}
          </div>

          {!detail && !entryActive && deletionNotice?.scope === detailScope &&
            <p className="record-delete-notice" role="status"><Check size={16} aria-hidden="true" />{recordCopy[deletionNotice.message]}</p>}
          {totalEntries === 0 && (
            <p className="daily-logs-empty">{recordCopy.empty}</p>
          )}

        <DailyRecords language={language} key={`${profile.id}:${dateStr}:${selectedGroup?.type || 'day'}`}
          receipt={!entryActive && !detailModalItem && entryReceipt?.date === dateStr && (entryReceipt.kind === 'meal' ? currentRecord.meals : currentRecord.workouts).some(entry => entry.id === entryReceipt.id) ? entryReceipt : null}
          onDismiss={() => setEntryReceipt(null)} count={totalEntries}>
          {
            [
              ...currentRecord.meals.map(m => ({ ...m, _type: 'meal' as const })),
              ...currentRecord.workouts.map(w => ({ ...w, _type: 'workout' as const }))
            ]
            .sort((a, b) => {
              const timeA = a.time || '00:00';
              const timeB = b.time || '00:00';
              return timeA.localeCompare(timeB);
            })
            .map(item => {
              const meal = item._type === 'meal';
              return (
                <li key={`${item._type}-${item.id}`}>
                  <button type="button" data-entry-kind={item._type} data-entry-id={item.id} data-meal-id={meal ? item.id : undefined} className="daily-record-open" onClick={event => {
                    recordOpener.current = event.currentTarget;
                    setDeletionNotice(null);
                    setSelection({ scope: detailScope, item });
                  }}>
                    <span className="fitness-record-mark" aria-hidden="true">
                      {meal && item.photo_path ? <MealThumbnail language={language} path={item.photo_path} /> : meal
                        ? <ForkKnife size={17} aria-hidden="true" /> : <Barbell size={17} aria-hidden="true" />}
                    </span>
                    <span className="fitness-record-copy">
                      <span className="daily-record-title">{meal ? item.name : (workoutActivityLabel(language, item.activity) || '—')}</span>
                      <span className="daily-record-meta">{item.time && `${formatHomeTime(language, item.time)} · `}{meal ? mealTypeLabel(language, item.type) : interpolate(recordCopy.workout, { duration: Number.isFinite(item.duration) ? displayNumber(item.duration) : '—' })}</span>
                    </span>
                    <span className="fitness-record-kcal">{meal ? '+' : '-'}{displayCalories(item.calories)} <small>kcal</small></span>
                    <CaretRight size={14} aria-hidden="true" />
                  </button>
                </li>
              );
            })
          }
        </DailyRecords>
      </div>
      </div>
      )}

      {/* Detail Modal */}
      {detailModalItem && (
        <EntryFormShell language={language} fitness liquidGlass dateContext={entryDate} title={recordCopy.detail} restoreFocusTo={recordOpener} desktopModal closeLabel={recordCopy.closeDetail} onClose={closeDetail}>
          <div className="record-detail-modal">
            <div className="record-detail-content entry-form-content">
              <div className="record-detail-heading">
                <h4 className="record-detail-main">
                  {detailModalItem._type === 'meal' ? detailModalItem.name : (workoutActivityLabel(language, detailModalItem.activity) || '—')}
                </h4>
                <p className="record-detail-secondary">
                  {detailModalItem._type === 'meal' ? mealTypeLabel(language, detailModalItem.type) : interpolate(recordCopy.workout, { duration: Number.isFinite(detailModalItem.duration) ? displayNumber(detailModalItem.duration) : '—' })}
                  {detailModalItem.time && ` · ${interpolate(recordCopy.detailTime, { time: formatHomeTime(language, detailModalItem.time) })}`}
                </p>
              </div>

              <p className="record-detail-energy">
                {detailModalItem._type === 'meal' ? '+' : '-'}{displayCalories(detailModalItem.calories)} <small>kcal</small>
              </p>

              {detailModalItem._type === 'meal' &&
                <MealMacroReadout language={language} meals={[detailModalItem]} />}

              {detailModalItem._type === 'meal' && detailModalItem.photo_path &&
                <MealThumbnail language={language} key={detailModalItem.photo_path} path={detailModalItem.photo_path} detail />}

              {liveDetailItem?._type === 'meal' && <div className="quick-detail">
                <button type="button" disabled={deleting} onClick={() => reuse(templateOf(liveDetailItem), undefined, true)}>
                  {quick.repeat}
                </button>
                <FavoriteStar language={language} favorites={favorites} template={templateOf(liveDetailItem)} />
                <FavoriteNotice language={language} favorites={favorites} />
              </div>}
              {liveDetailItem?._type === 'workout' && <>
                <p className="quick-notice">
                  {liveDetailItem.workoutMeta?.intensity && exercise[liveDetailItem.workoutMeta.intensity] + ' · '}
                  {liveDetailItem.calories == null ? exercise.noEnergy : !liveDetailItem.workoutMeta?.source ? exercise.unknown :
                    liveDetailItem.workoutMeta.source === 'manual' ? exercise.manualValue : exercise[liveDetailItem.workoutMeta.source]}
                </p>
                <div className="quick-detail">
                  <button type="button" disabled={deleting} onClick={() => reuseExercise(exerciseTemplate(liveDetailItem), undefined, true)}>
                    {exercise.repeat}
                  </button>
                  <ExerciseStar language={language} favorites={library} template={exerciseTemplate(liveDetailItem)} />
                  <ExerciseNotice language={language} favorites={library} />
                </div>
              </>}
              {detailModalItem.details && <p className="record-detail-details">{detailModalItem.details}</p>}

              {detailModalItem._type === 'workout' && (detailModalItem.distance || detailModalItem.pace) &&
                <dl className="record-detail-meta">
                  {!!detailModalItem.distance && <div>
                    <dt>{recordCopy.distance}</dt><dd>{displayNumber(detailModalItem.distance)} km</dd>
                  </div>}
                  {detailModalItem.pace && <div>
                    <dt>{recordCopy.pace}</dt><dd>{detailModalItem.pace} /km</dd>
                  </div>}
                </dl>}
            </div>

            {!liveDetailItem && !deletion && <p className="record-delete-error" role="status">{recordCopy.removedRecord}</p>}
            <div className="record-detail-actions">
              <button 
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  const item = liveDetailItem;
                  if (!item) return;
                  closeDetail();
                  if (item._type === 'meal') startEditMeal(item as MealEntry);
                  else startEditWorkout(item as WorkoutEntry);
                }}
                className="record-detail-edit" disabled={!liveDetailItem || deleting}
              >
                <PencilSimple size={18} aria-hidden="true" /> {recordCopy.edit}
              </button>
              <button ref={detailDeleteButton} type="button" disabled={!liveDetailItem || deleting}
                className="record-detail-delete" onClick={() => setDeletion({})}>
                <Trash size={18} aria-hidden="true" /> {recordCopy.remove}
              </button>
            </div>
          </div>
          {deletion && <ConfirmRecordDeletion language={language} item={detailModalItem} date={panelSubtitle} deleting={deleting}
            available={!!liveDetailItem} error={deletion.error && recordCopy[deletion.error]} onCancel={cancelRecordDeletion} onConfirm={confirmRecordDeletion} />}
        </EntryFormShell>
      )}

      {habit.undo && !entryActive && !detail && !habitReview && !entryReceipt &&
        <HabitUndo key={habit.undo.receipt?.expires} change={habit.undo} controller={habitController} language={language} />}
      {counter && counter.date === dateStr && (
        <EntryFormShell language={language} fitness liquidGlass dailyEditor dateContext={entryDate}
          title={habitCopy[counter.field]} onClose={closeCounter} restoreFocusTo={habitOpener}>
          <form className="entry-form entry-weight-form habit-form" onSubmit={event => {
            event.preventDefault();
            if (!validQuantity) return;
            habitController.set(dateStr, counter.field, result);
            closeCounter();
          }}>
            <div className="entry-form-content">
              <CaloriGlassSelector<CounterDraft['mode']> label={habitCopy.operation} className="quick-tabs"
                options={(['add','replace'] as const).map(value => ({ value, label: habitCopy[value] }))}
                value={counter.mode} onChange={mode => mode !== counter.mode && setCounter({ ...counter, mode,
                  input: mode === 'replace' ? String(counter.initial) : '' })} />
              {counter.mode === 'add' && <div className="habit-presets">
                {(counter.field === 'water' ? [100, 250, 500, 750] : [500, 1000, 2000]).map(amount =>
                  <button key={amount} type="button" aria-pressed={quantity === amount}
                    onClick={() => setCounter({ ...counter, input: String(amount) })}>
                    +{displayNumber(amount)}
                  </button>)}
              </div>}
              <div className="entry-field">
                <label className="entry-field-label" htmlFor={dayContextId + '-amount'}>
                  {counter.mode === 'add' ? habitCopy.quantity : habitCopy.total} ({counter.field === 'water' ? 'ml' : habitCopy.steps.toLowerCase()})
                </label>
                <input id={dayContextId + '-amount'} type="text" inputMode="numeric" value={counter.input}
                  aria-invalid={!!counter.input && !validQuantity} aria-describedby={dayContextId + '-preview'}
                  onFocus={event => event.target.select()}
                  onChange={event => setCounter({ ...counter, input: event.target.value })} />
              </div>
              <output id={dayContextId + '-preview'} aria-live="polite">
                {counter.input && !validQuantity ? habitCopy.whole : <>
                  {habitCopy.total} · {displayNumber(counter.initial)}
                  {validQuantity && <> → <strong>{displayNumber(result)}</strong></>}
                  {counter.field === 'water' ? ' ml' : ''}
                </>}
              </output>
            </div>
            <div className="entry-form-footer">
              <button type="button" className="entry-cancel" onClick={closeCounter}>{recordCopy.cancel}</button>
              <button type="submit" className="entry-save entry-weight-save" disabled={!validQuantity || result === counter.initial}>
                <Check size={18} weight="bold" aria-hidden="true" /> {counter.mode === 'add' ? habitCopy.add : habitCopy.saveTotal}
              </button>
            </div>
          </form>
        </EntryFormShell>
      )}

      {/* Weight uses the same accessible shell and selected-day context as other records. */}
      {isEditingWeight && (
        <EntryFormShell language={language} fitness liquidGlass dateContext={entryDate} title={currentRecord.weight ? habitCopy.editWeight : habitCopy.logWeight} dailyEditor onClose={closeWeight} restoreFocusTo={habitOpener}>
          <form className="entry-form entry-weight-form habit-form" aria-busy={savingWeight} onSubmit={async event => {
            event.preventDefault();
            const weight = editWeightVal.trim() === '' ? 0 : parseDecimalInput(editWeightVal);
            const valid = Number.isFinite(weight) && weight > 0;
            setWeightInvalid(!valid);
            if (valid) await handleSetWeight(weight);
          }}>
            <div className="entry-form-content">

              {habit.hasPendingChanges && <p role="status">{habit.failure ? recordFailureLabel(language, habit.failure) : habitCopy.saving}</p>}
              <div className="entry-field">
                <label className="entry-field-label" htmlFor={dayContextId + '-weight'}>{habitCopy.weight} <span>(kg)</span></label>
                <input id={dayContextId + '-weight'} name="weight" type="text" inputMode="decimal"
                  value={editWeightVal}
                  aria-invalid={weightInvalid || undefined} aria-describedby={weightInvalid ? dayContextId + '-weight-error' : undefined}
                  onChange={event => { setWeightInvalid(false); setEditWeightVal(event.target.value); }}
                />
                {previousWeight && <p className="habit-previous">
                  {habitCopy.previous} · {formatDecimalInput(language, previousWeight.weight)} kg · <time dateTime={previousWeight.dateStr}>
                    {formatHomeDate(language, previousWeight.dateStr, 'short')}</time>
                </p>}
                {weightInvalid && <p id={dayContextId + '-weight-error'} role="alert" className="entry-error">{habitCopy.invalidWeight}</p>}
              </div>
            </div>
            <div className="entry-form-footer">
              <button type="button" className="entry-cancel" disabled={savingWeight} onClick={closeWeight}>{recordCopy.cancel}</button>
              <button type="submit" className="entry-save entry-weight-save" disabled={savingWeight || habit.hasPendingChanges}><Check size={18} weight="bold" aria-hidden="true" /> {savingWeight ? habitCopy.saving : habitCopy.saveWeight}</button>
            </div>
          </form>
        </EntryFormShell>
      )}

      {/* Edit Modal para Comidas */}
      {editingMealId && (
        <EntryFormShell language={language} fitness liquidGlass dateContext={entryDate} title={entryText.editMeal} restoreFocusTo={recordOpener} onClose={closeEntry} dailyEditor>
          <form onChangeCapture={markEntryChanged} onSubmit={handleAddMeal} aria-busy={savingMeal || photoProcessing} className="entry-form p-4 flex flex-col gap-4">
            <div className="entry-form-content entry-fields-grid entry-meal-fields entry-edit-fields">

              <div className="entry-field entry-description">
                <label className="entry-field-label" htmlFor="edit-meal-description">{entryText.description}</label>
                <AutoResizeTextarea id="edit-meal-description"
                  required
                  inputMode="text"
                  placeholder={entryText.descriptionHint}
                  value={mealName} onChange={e => { reviseEstimate('mealInput'); setMealName(e.target.value); }}
                  className="flex-1 bg-slate-100 text-slate-900 dark:bg-[#0d1117] dark:text-white border border-slate-200 dark:border-gray-800 rounded-md px-3 py-2 text-sm focus:outline-none focus:border-blue-500"
                />
              </div>
              <div className="entry-field entry-type">
                <label className="entry-field-label" htmlFor="edit-meal-type">{entryText.mealType}</label>
                <select id="edit-meal-type"
                  value={mealType} onChange={e => selectMealType(e.target.value as MealType)}
                  className="bg-slate-100 text-slate-900 dark:bg-[#0d1117] dark:text-white border border-slate-200 dark:border-gray-800 rounded-md px-3 py-2 text-sm focus:outline-none focus:border-blue-500"
                >
                  {mealTypes.map(type => <option key={type} value={type}>{mealTypeLabel(language, type)}</option>)}
                </select>
              </div>
              <div className="fitness-field-pair fitness-meal-pair">
                <div className="entry-field entry-calories">
                  <label className="entry-field-label" htmlFor="edit-meal-calories">{entryText.calories}</label>
                  <div className="entry-unit-control">
                    <input id="edit-meal-calories"
                      aria-describedby="edit-meal-kcal" required
                      type="number" inputMode="numeric" pattern="[0-9]*" min="0" placeholder="Kcal"
                      value={mealCals} onChange={e => { reviseEstimate('mealCalories'); setMealCals(e.target.value === '' ? '' : Number(e.target.value)); }}
                      className="w-24 bg-slate-100 text-slate-900 dark:bg-[#0d1117] dark:text-white border border-slate-200 dark:border-gray-800 rounded-md px-3 py-2 text-sm focus:outline-none focus:border-blue-500"
                    />
                    <span id="edit-meal-kcal" className="entry-unit">kcal</span>
                  </div>
                </div>
                {renderTimeField("edit-meal-time", mealTime, changeMealTime)}
              </div>
              <div className="entry-photo-section">
                <p className="entry-photo-hint">{entryText.photoHint}</p>
                {mealPhotoControls}
              </div>
              {mealEstimateControls}
              {mealMacroControls}
              <details className="fitness-extras">
                <summary>{entryText.notes} <span>{entryText.optionalNotes}</span></summary>
                <div className="fitness-extra-fields">
                  <div className="entry-field entry-notes">
                    <label className="entry-field-label" htmlFor="edit-meal-notes">{entryText.notes} <span>· {entryText.optional}</span></label>
                    <AutoResizeTextarea id="edit-meal-notes"
                      placeholder={entryText.notesHint}
                      value={mealDetails} onChange={e => { reviseEstimate('mealInput'); setMealDetails(e.target.value); }}
                      className="flex-[2] bg-slate-100 text-slate-900 dark:bg-[#0d1117] dark:text-white border border-slate-200 dark:border-gray-800 rounded-md px-3 py-2 text-sm focus:outline-none focus:border-blue-500"
                    />
                  </div>
                </div>
              </details>

            </div>
            {mealErrorMessage && <p className="meal-write-error" role="alert">{mealErrorMessage}</p>}
            <div className="entry-form-footer">
              <button type="button" className="entry-cancel" disabled={savingMeal || photoBlocksClose} onClick={closeEntry}>{entryText.cancel}</button>
              <button type="submit" disabled={savingMeal || photoProcessing} className="entry-save">
                <Check weight="bold" /> {savingMeal ? entryText.saving : photoProcessing ? entryText.preparingPhoto : entryText.saveChanges}
              </button>
            </div>
          </form>
        </EntryFormShell>
      )}

      {/* Edit Modal para Entrenamiento */}
      {editingWorkoutId && (
        <EntryFormShell language={language} fitness liquidGlass dateContext={entryDate} title={entryText.editWorkout} restoreFocusTo={recordOpener} onClose={closeEntry} dailyEditor>
          <form onChangeCapture={markEntryChanged} onSubmit={handleAddWorkout} aria-busy={savingWorkout} className="entry-form p-4 flex flex-col gap-4">
            <div className="entry-form-content entry-fields-grid entry-workout-fields entry-edit-fields">

              <div className="entry-field entry-description entry-activity">
                <label className="entry-field-label" htmlFor="edit-workout-activity">{entryText.activity}</label>
                <AutoResizeTextarea id="edit-workout-activity"
                  required
                  placeholder={entryText.activityHint}
                  value={workCategory && workActivity === workCategory ? workoutActivityLabel(language, workActivity) : workActivity} onChange={e => { changeActivity(e.target.value); }}
                  className="flex-1 bg-slate-100 text-slate-900 dark:bg-[#0d1117] dark:text-white border border-slate-200 dark:border-gray-800 rounded-md px-3 py-2 text-sm focus:outline-none focus:border-orange-500"
                />
              </div>
              {workCategoryControls}
              <div className="fitness-field-pair">
                <div className="entry-field entry-duration">
                  <label className="entry-field-label" htmlFor="edit-workout-duration">{entryText.duration}</label>
                  <div className="entry-unit-control">
                    <input id="edit-workout-duration"
                      required
                      type="number" inputMode="numeric" pattern="[0-9]*" min="0" placeholder={entryText.minutes}
                      value={workDuration} onChange={e => { changeDuration(e.target.value === '' ? '' : Number(e.target.value)); }}
                      className="w-24 bg-slate-100 text-slate-900 dark:bg-[#0d1117] dark:text-white border border-slate-200 dark:border-gray-800 rounded-md px-3 py-2 text-sm focus:outline-none focus:border-orange-500"
                    />
                    <span className="entry-unit" aria-hidden="true">min</span></div>
                </div>
                <div className="entry-field entry-calories">
                  <label className="entry-field-label" htmlFor="edit-workout-calories">{entryText.calories}</label>
                  <div className="entry-unit-control">
                    <input id="edit-workout-calories"
                      aria-describedby="edit-workout-kcal" required
                      type="number" inputMode="numeric" pattern="[0-9]*" min="0" placeholder="Kcal"
                      value={workCals} onChange={e => { changeCalories(e.target.value); }}
                      className="w-24 bg-slate-100 text-slate-900 dark:bg-[#0d1117] dark:text-white border border-slate-200 dark:border-gray-800 rounded-md px-3 py-2 text-sm focus:outline-none focus:border-orange-500"
                    />
                    <span id="edit-workout-kcal" className="entry-unit">kcal</span>
                  </div>
                </div>
              </div>
              {workOptions}
              {renderTimeField("edit-workout-time", workTime, setWorkTime)}
              {workEstimateControls}
              <div className="entry-workout-metrics flex gap-4">
                <div className="entry-field entry-distance">
                  <label className="entry-field-label" htmlFor="edit-workout-distance">{entryText.distance} <span className="sr-only">(km)</span></label>
                  <div className="entry-unit-control">
                    <input id="edit-workout-distance"
                      type="text" inputMode="decimal" placeholder={entryText.optional}
                      value={workDistance} onChange={e => { changeWorkoutInput(); setWorkDistance(e.target.value); }}
                      className="flex-1 max-md:min-w-0 bg-slate-100 text-slate-900 dark:bg-[#0d1117] dark:text-white border border-slate-200 dark:border-gray-800 rounded-md px-3 py-2 text-sm focus:outline-none focus:border-orange-500"
                    />
                    <span className="entry-unit" aria-hidden="true">km</span>
                  </div>
                </div>
                <div className="entry-field entry-pace">
                  <label className="entry-field-label" htmlFor="edit-workout-pace">{entryText.pace}</label>
                  <input id="edit-workout-pace"
                    type="text" placeholder={entryText.paceEditHint}
                    value={workPace} onChange={e => { changeWorkoutInput(); setWorkPace(e.target.value); }}
                    className="flex-1 max-md:min-w-0 bg-slate-100 text-slate-900 dark:bg-[#0d1117] dark:text-white border border-slate-200 dark:border-gray-800 rounded-md px-3 py-2 text-sm focus:outline-none focus:border-orange-500"
                  />
                </div>
              </div>
              <div className="entry-field entry-notes">
                <label className="entry-field-label" htmlFor="edit-workout-notes">{selectedWorkCategory === 'Gimnasio' ? entryText.routine : entryText.notes} <span>· {entryText.optional}</span></label>
                <AutoResizeTextarea id="edit-workout-notes"
                  placeholder={selectedWorkCategory === 'Gimnasio' ? entryText.routineHint : entryText.notesHint}
                  value={workDetails} onChange={e => { changeWorkoutInput(true); setWorkDetails(e.target.value); }}
                  className="flex-[2] bg-slate-100 text-slate-900 dark:bg-[#0d1117] dark:text-white border border-slate-200 dark:border-gray-800 rounded-md px-3 py-2 text-sm focus:outline-none focus:border-orange-500"
                />
              </div>

            </div>
            <div className="entry-form-footer">
              <button type="button" className="entry-cancel" disabled={savingWorkout} onClick={closeEntry}>{entryText.cancel}</button>
              <button type="submit" disabled={savingWorkout} className="entry-save">
                <Check weight="bold" /> {savingWorkout ? entryText.saving : entryText.saveChanges}
              </button>
            </div>
          </form>
        </EntryFormShell>
      )}
    </div>
  );
};

export default DailyPanel;

