import { goalEditor } from '../i18n/goalEditor.ts';
import { goalPresentation } from '../i18n/goalPresentation.ts';
import type { Language } from '../i18n/language.ts';
import { useState, type FormEvent } from 'react';
import { generateUUID } from '../utils/helpers';
import { goalDates, goalPresetRange, isGoalStartAllowed, parseGoalProposal,
  type CoachGoalProposal, type CoachGoalType } from '../utils/coachGoals';
import { CoachGoalPeriod } from './CoachGoalCard';

const periods = ['week', 'month', 'next_month', 'custom'] as const;
type Period = typeof periods[number];

export default function CoachGoalCreateForm({ today, onReview, onBack, initialProposal, busy = false, language = 'es' }: {
  today: string; onReview: (proposal: CoachGoalProposal) => void; onBack: () => void;
  initialProposal?: CoachGoalProposal; busy?: boolean; language?: Language;
}) {
  const [type, setType] = useState<CoachGoalType>(initialProposal?.type ?? 'workout_sessions');
  const [activity, setActivity] = useState<string>(initialProposal?.activity ?? '');
  const [period, setPeriod] = useState<Period>(initialProposal ? 'custom' : 'week');
  const [custom, setCustom] = useState({ startDate: initialProposal?.startDate ?? today, endDate: initialProposal?.endDate ?? today });
  const [target, setTarget] = useState(initialProposal ? String(initialProposal.target) : '');
  const [threshold, setThreshold] = useState(initialProposal?.stepThreshold != null ? String(initialProposal.stepThreshold) : '');
  const [invalid, setInvalid] = useState(false);
  const copy = goalEditor[language];
  const dates = period === 'custom' ? custom : goalPresetRange(period, today);
  const workout = type === 'workout_sessions';

  const review = (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const proposal = parseGoalProposal({
      ...dates, operation: 'accept', id: initialProposal?.id ?? generateUUID(), type, target: Number(target),
      ...(workout && activity ? { activity } : {}), stepThreshold: workout ? null : Number(threshold),
    });
    if (!proposal || !isGoalStartAllowed(dates, today)) {
      setInvalid(true);
      return;
    }
    onReview(proposal);
  };

  return <form className={initialProposal ? 'coach-goal-edit chat-goal-proposal-editor' : 'coach-goal-edit'} onSubmit={review}>
    <h4 data-goal-step tabIndex={-1}>{initialProposal ? copy.edit : copy.create}</h4>
    <label>{copy.type}
      <select value={type} disabled={busy} onChange={event => { setType(event.target.value as CoachGoalType); setInvalid(false); }}>
        <option value="workout_sessions">{copy.workouts}</option>
        <option value="step_days">{copy.steps}</option>
      </select>
    </label>
    {workout && <label>{copy.activity}
      <select value={activity} disabled={busy} onChange={event => setActivity(event.target.value)}>
        <option value="">{copy.any}</option>
        {Object.entries(goalPresentation[language].activities).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
    </label>}
    <label>{copy.period}
      <select value={period} disabled={busy} onChange={event => { setPeriod(event.target.value as Period); setInvalid(false); }}>
        {periods.map(value => <option key={value} value={value}>{copy.periods[value]}</option>)}
      </select>
    </label>
    {period === 'custom' ? <div className="coach-goal-date-fields">
      <label>{copy.start}
        <input type="date" required value={custom.startDate} disabled={busy} onChange={event => setCustom({ ...custom, startDate: event.target.value })} />
      </label>
      <label>{copy.end}
        <input type="date" required min={today} value={custom.endDate} disabled={busy} onChange={event => setCustom({ ...custom, endDate: event.target.value })} />
      </label>
    </div> : <CoachGoalPeriod language={language} {...dates} />}
    <label>{workout ? copy.sessions : copy.days}
      <input type="number" inputMode="numeric" min={1} max={workout ? 31 : goalDates(dates).length || 31}
        step={1} required value={target} disabled={busy} onChange={event => setTarget(event.target.value)} />
    </label>
    {!workout && <label>{copy.dailySteps}
      <input type="number" inputMode="numeric" min={100} max={100000} step={1} required
        value={threshold} disabled={busy} onChange={event => setThreshold(event.target.value)} />
    </label>}
    {invalid && <p className="coach-goal-feedback" data-tone="error" role="alert">{copy.invalid}</p>}
    <div className="coach-goal-actions">
      <button type="submit" disabled={busy}>{initialProposal ? copy.reviewChanges : copy.review}</button>
      <button type="button" disabled={busy} className="coach-goal-back" onClick={onBack}>{copy.back}</button>
    </div>
  </form>;
}
