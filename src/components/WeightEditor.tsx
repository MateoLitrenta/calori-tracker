import { useEffect, useId, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { Check } from '@phosphor-icons/react';
import toast from 'react-hot-toast';
import type { DailyRecord, DailyRecordsMap, UserProfile } from '../types';
import { formatHomeDate, home } from '../i18n/home.ts';
import { formatDecimalInput, formatNumber, parseDecimalInput, type Language } from '../i18n/language.ts';
import { recordFailureLabel, recordsCopy } from '../i18n/records.ts';
import { type HabitDraftController, previousMeasurement } from '../lib/habitDraft';
import { reviewEntryBase } from '../lib/entrySubmission';
import { recordErrorAppearance, type RecordWriter } from '../lib/recordFeedback';
import EntryFormShell from './EntryFormShell';

export function HabitUndo({ controller, change, language }: {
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

export function WeightEditor({ language, initial, currentRecord, profile, records, habitController, onUpdateRecord, habitOpener, onClose }: {
  language: Language;
  initial: DailyRecord;
  currentRecord: DailyRecord;
  profile: UserProfile;
  records?: DailyRecordsMap;
  habitController: HabitDraftController;
  onUpdateRecord: RecordWriter;
  habitOpener: RefObject<HTMLButtonElement | null>;
  onClose: () => void;
}) {
  const { habits: habitCopy, records: recordCopy } = home[language];
  const dateStr = initial.dateStr;
  const dayContextId = useId();
  const entryDate = <p className="entry-date-context">{recordsCopy[language].entry.date} <time dateTime={dateStr}>{formatHomeDate(language, dateStr, 'short')}</time></p>;
  const previousWeight = previousMeasurement(records ?? profile.records ?? {}, dateStr);
  const habit = habitController.view(dateStr, currentRecord);
  const weightDraftBaseRef = useRef<DailyRecord | null>(initial);
  const [editWeightVal, setEditWeightVal] = useState(() => initial.weight ? formatDecimalInput(language, initial.weight) : '');
  const [weightInvalid, setWeightInvalid] = useState(false);
  const savingWeightRef = useRef(false);
  const [savingWeight, setSavingWeight] = useState(false);
  const closeWeight = () => { if (!savingWeightRef.current) onClose(); };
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
      onClose();
      return true;
    } catch {
      toast.error(habitCopy.weightFailure, recordErrorAppearance);
      return false;
    } finally {
      savingWeightRef.current = false;
      setSavingWeight(false);
    }
  };

  return (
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
  );
}
