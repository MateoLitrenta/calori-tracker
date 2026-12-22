import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Barbell, CaretRight, Plus } from '@phosphor-icons/react';
import { parseISO } from 'date-fns';
import { coachGoalDateLabel } from '../utils/coachGoalPresentation';
import type { DailyRecord, UserProfile } from '../types';
import { useAppStore } from '../hooks/useAppStore';
import { useCoachGoals } from '../hooks/useCoachGoals';
import { buildGoalHistory, evaluateCoachGoal, goalEffectiveToday } from '../utils/coachGoals';
import { goalPresentation } from '../i18n/goalPresentation';
import { formatDate, formatNumber, translatePlural, type Language } from '../i18n/language';
import { profileMessages } from '../i18n/profile';
import { home } from '../i18n/home';
import { civilDate, latestWeightMeasurement } from '../utils/profileWeight';
import { snapshotEntryRecord } from '../lib/entrySubmission';
import CoachGoalsPanel from './CoachGoalsPanel';
import { WeightEditor, HabitUndo } from './WeightEditor';

type Props = { profile: UserProfile; language: Language };

export function ProfileWeight({ profile, language, disabled }: Props & { disabled: boolean }) {
  const { updateRecord, habitDrafts, unsettledDates = [] } = useAppStore();
  const [initial, setInitial] = useState<DailyRecord | null>(null);
  const [, refresh] = useState(0);
  const opener = useRef<HTMLButtonElement>(null);
  useEffect(() => habitDrafts.subscribe(() => refresh(value => value + 1)), [habitDrafts]);
  const today = civilDate(new Date());
  const measurement = latestWeightMeasurement(profile.records, today);
  const copy = profileMessages[language].personal.weight;
  const habits = home[language].habits;
  // Capture the local day at the click. A draft kept open past midnight stays on its labelled day.
  const recordFor = (dateStr: string) => snapshotEntryRecord(profile.records[dateStr] ?? {
    dateStr, date: parseISO(dateStr), steps: 0, water: 0, meals: [], workouts: [], version: null,
  }, profile.recordGeneration);
  const day = initial?.dateStr ?? today;
  const habit = habitDrafts.view(day);
  const blocked = habit.status === 'conflict' || habit.status === 'unconfirmed';
  return <div className="profile-weigh">
    <div>
      <h3 className="profile-subheading">{language === 'en' ? 'Current weight' : 'Peso actual'}</h3>
      {measurement && <strong className="profile-weight-value">{formatNumber(language, measurement.weight, { minimumFractionDigits: 1, maximumFractionDigits: 3 })} <small>kg</small></strong>}
      <p className="profile-muted">{measurement
        ? <time dateTime={measurement.dateStr}>{formatDate(language, parseISO(measurement.dateStr), { dateStyle: 'medium' })}</time>
        : copy.none}</p>
    </div>
    <button ref={opener} type="button" className="profile-button profile-button-neutral"
      disabled={disabled || blocked || habit.hasPendingChanges}
      onClick={() => setInitial(recordFor(civilDate(new Date())))}>
      <Plus size={17} aria-hidden="true" />{habits.logWeight}
    </button>
    {(unsettledDates.includes(day) || unsettledDates.includes('*')) &&
      <p role="status">{language === 'en' ? 'Pending sync. Showing confirmed data.' : 'Sincronización pendiente. Se muestran los datos confirmados.'}</p>}
    {blocked ? <p role="alert">{habit.status === 'conflict' ? habits.conflict : habits.unconfirmed}
      {language === 'en' ? ' Review in Home.' : ' Revisá el cambio en Inicio.'}</p>
      : habit.hasPendingChanges && <p role="status">{habits.saving}</p>}
    {habit.undoConflict && <p role="alert">{habits.undoConflict}</p>}
    {initial && <WeightEditor language={language} initial={initial} profile={profile} currentRecord={recordFor(day)}
      habitController={habitDrafts} onUpdateRecord={updateRecord} habitOpener={opener} onClose={() => setInitial(null)} />}
    {!initial && habit.undo?.field === 'weight' && <HabitUndo key={habit.undo.receipt?.expires}
      controller={habitDrafts} change={habit.undo} language={language} />}
  </div>;
}

export function SportsGoals({ profile, language }: Props) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const { unsettledDates = [] } = useAppStore();
  const goals = useCoachGoals(profile.user_id);
  const lastHeight = useRef(0);
  // Focus refresh clears the cards between pointerdown and click. Reserve only
  // their space while loading, never a previous owner's progress or permissions.
  useLayoutEffect(() => {
    const button = trigger.current;
    if (!button) return;
    if (goals.status === 'loading') {
      if (lastHeight.current) button.style.minHeight = lastHeight.current + 'px';
      return;
    }
    button.style.removeProperty('min-height');
    const measure = () => { lastHeight.current = button.getBoundingClientRect().height; };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(button);
    return () => observer.disconnect();
  }, [goals.status]);
  const today = goalEffectiveToday();
  const history = useMemo(() => buildGoalHistory(profile.records, today), [profile.records, today]);
  const copy = goalPresentation[language];
  const active = goals.status === 'ready' ? goals.goals.filter(goal => goal.status === 'active'
    && goal.startDate <= today && goal.endDate >= today) : [];
  return <>
    <button type="button" ref={trigger} className="profile-sports" aria-haspopup="dialog"
      onClick={() => { setOpen(true); void goals.reload(); }}>
      <Barbell size={20} aria-hidden="true" />
      <span>{language === 'en' ? 'Sports goals' : 'Objetivos deportivos'}
        {active.slice(0, 2).map(goal => {
          const { registered } = evaluateCoachGoal(goal, history, today);
          const pending = unsettledDates.some(date => date === '*' || (date >= goal.startDate && date <= today));
          const name = goal.activity ? copy.activities[goal.activity] : copy.kind[goal.type] +
            (goal.stepThreshold ? ' · ' + formatNumber(language, goal.stepThreshold) : '');
          return <span className="profile-muted block" key={goal.id}>{name} · {pending ? (language === 'en' ? 'Pending sync' : 'Sincronización pendiente') : registered === null
            ? copy.incompletePeriod
            : formatNumber(language, registered) + '/' + formatNumber(language, goal.target) + ' ' + translatePlural(language, goal.target, copy.units[goal.type])}
            {' · '}{coachGoalDateLabel(goal.startDate, language)} – {coachGoalDateLabel(goal.endDate, language)}
          </span>;
        })}
      </span>
      <CaretRight size={18} aria-hidden="true" />
    </button>
    {open && profile.user_id && <CoachGoalsPanel language={language} resource={goals} history={history} today={today} userId={profile.user_id}
      restoreFocusTo={trigger} onClose={() => setOpen(false)} />}
  </>;
}
