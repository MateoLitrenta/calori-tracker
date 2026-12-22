import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Barbell, CaretRight, LockSimple, Plus } from '@phosphor-icons/react';
import { parseISO } from 'date-fns';
import { profileGoalSummary } from '../utils/profileGoalSummary';
import { commercialFeatureIssue, nextCommercialPlan, useCommercialExperience } from '../lib/commercialExperience.ts';
import { commercialCopy } from '../i18n/commercial.ts';
import type { DailyRecord, UserProfile } from '../types';
import { useAppStore } from '../hooks/useAppStore';
import { useCoachGoals } from '../hooks/useCoachGoals';
import { buildGoalHistory, goalEffectiveToday } from '../utils/coachGoals';
import { formatDate, formatNumber, type Language } from '../i18n/language';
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
  const commercial = useCommercialExperience();
  const status = commercial?.resource.status === 'ready' && !commercial.resource.refreshError
    ? commercial.resource.value : undefined;
  const restriction = status?.entitlements.plan === 'free' && commercialFeatureIssue(status, { feature: 'goals' });
  const upgrade = restriction ? nextCommercialPlan(restriction, status) : undefined;
  const en = language === 'en';
  const title = en ? 'Sports goals' : 'Objetivos deportivos';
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
  }, [goals.status, upgrade]);
  const today = goalEffectiveToday();
  const history = useMemo(() => buildGoalHistory(profile.records, today), [profile.records, today]);
  const active = goals.status === 'ready' ? goals.goals.filter(goal => goal.status === 'active'
    && goal.startDate <= today && goal.endDate >= today) : [];
  const plan = upgrade && commercialCopy[language].plans[upgrade];
  const showExisting = !plan || open || goals.status === 'error' || goals.goals.length > 0;
  return <>
    {plan && <div className="profile-sports-offer">
      <div><Barbell size={20} aria-hidden="true" />{title}
        <span><LockSimple size={16} aria-hidden="true" />{en ? 'From ' : 'Desde '}{plan}</span>
      </div>
      <p className="profile-muted">{en ? 'Set workout goals and track your weekly progress with your Coach.'
        : 'Creá objetivos de entrenamiento y seguí tu progreso semanal con el Coach.'}</p>
      <button type="button" className="profile-button profile-button-neutral" aria-haspopup="dialog"
        onClick={event => {
          // WebKit pointer activation does not always focus the opener for the dialog.
          event.currentTarget.focus({ preventScroll: true });
          commercial?.openPlans();
        }}>{en ? 'Explore ' : 'Conocer '}{plan}</button>
    </div>}
    {showExisting && <button type="button" ref={trigger} className="profile-sports" aria-haspopup="dialog"
      onClick={() => { setOpen(true); void goals.reload(); }}>
      <Barbell size={20} aria-hidden="true" />
      <span>{plan ? (en ? 'View my goals' : 'Ver mis objetivos') : title}
        {active.slice(0, 2).map(goal => {
          const summary = profileGoalSummary(goal, history, today, unsettledDates, language);
          return <span className="profile-sport-progress" key={goal.id}>
            <span>{summary.name} · {summary.count}</span>
            <span className="profile-muted"><span data-reached={summary.reached}>{summary.state}</span> · <span className="profile-sport-period">{summary.period}</span></span>
          </span>;
        })}
      </span>
      <CaretRight size={18} aria-hidden="true" />
    </button>}
    {open && profile.user_id && <CoachGoalsPanel language={language} resource={goals} history={history} today={today} userId={profile.user_id}
      restoreFocusTo={trigger} onClose={() => setOpen(false)} />}
  </>;
}
