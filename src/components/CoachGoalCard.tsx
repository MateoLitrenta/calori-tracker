import type { ReactNode } from 'react';
import { Barbell, CaretDown, Footprints, Trophy } from '@phosphor-icons/react';
import type { HabitDay } from '../utils/coachContextContract';
import { evaluateCoachGoal, goalDates, type CoachGoal } from '../utils/coachGoals';
import type { CoachGoalsResource } from '../hooks/useCoachGoals';
import { coachGoalDateLabel, goalLabel } from '../utils/coachGoalPresentation';
import { goalPresentation } from '../i18n/goalPresentation.ts';
import { formatNumber, interpolate, translatePlural, type Language } from '../i18n/language.ts';
import './CoachGoals.css';

export function CoachGoalPeriod({ startDate, endDate, language = 'es' }: Pick<CoachGoal, 'startDate' | 'endDate'> & { language?: Language }) {
  return <p className="coach-goal-period">
    <time dateTime={startDate}>{coachGoalDateLabel(startDate, language)}</time>
    {endDate !== startDate && <> – <time dateTime={endDate}>{coachGoalDateLabel(endDate, language)}</time></>}
  </p>;
}

export default function CoachGoalCard({ goal, history, today, children, language = 'es' }: {
  goal: CoachGoal; history?: HabitDay[]; today: string; children?: ReactNode; language?: Language;
}) {
  const copy = goalPresentation[language];
  const label = goalLabel(goal, language);
  const activity = goal.activity ? copy.activities[goal.activity] : undefined;
  const progress = goal.status === 'active' && history ? evaluateCoachGoal(goal, history, today) : undefined;
  const result = goal.status === 'closed' ? goal.result : undefined;
  const workout = goal.type === 'workout_sessions';
  const registered = result?.registered ?? progress?.registered ?? null;
  const percent = result ? result.percentage : registered === null ? null : Math.round(registered / goal.target * 100);
  const reached = progress?.classification === 'registered_target_reached';
  const fulfilled = result?.outcome === 'fulfilled';
  const unit = translatePlural(language, goal.target, copy.units[goal.type]);
  const Icon = fulfilled ? Trophy : workout ? Barbell : Footprints;
  const state = goal.status === 'cancelled' ? copy.status.cancelled
    : fulfilled ? copy.status.fulfilled
      : result?.outcome === 'not_reached' ? copy.status.notReached
        : result?.outcome === 'insufficient_evidence' ? copy.status.insufficient
          : progress?.phase === 'not_started' ? copy.status.scheduled
            : progress?.phase === 'ended' || goal.status === 'closed' ? copy.status.periodEnded
              : reached ? registered !== null && registered > goal.target ? copy.status.surpassed : copy.status.reached
                : copy.status.inProgress;
  const observedDays = result?.observedDays ?? progress?.observedDays ?? 0;
  const elapsedDays = result ? goalDates(goal).length : progress?.elapsedDays ?? 0;
  const insufficient = result?.outcome === 'insufficient_evidence';
  const unresolved = result?.unresolvedEntries ?? 0;
  const localizedPercent = percent === null ? '' : formatNumber(language, percent / 100, { style: 'percent' });
  const formattedPercent = language === 'es' ? localizedPercent.replace(/\s*%$/, ' %') : localizedPercent;
  const percentLabel = fulfilled && unresolved > 0 ? interpolate(copy.minimumPercent, { percent: formattedPercent }) : formattedPercent;
  return <article className="coach-goal-card" data-goal-result={result?.outcome ?? goal.status} aria-label={label}>
    <div className="coach-goal-top">
      <span className="coach-goal-kind"><Icon size={18} aria-hidden="true" />{activity ?? copy.kind[goal.type]}</span>
      <span className="coach-goal-state" data-reached={fulfilled || reached || undefined}>{state}</span>
    </div>
    <h3 data-goal-id={children ? goal.id : undefined} tabIndex={children ? -1 : undefined}>{label}</h3>
    <CoachGoalPeriod startDate={goal.startDate} endDate={goal.endDate} language={language} />
    {goal.status !== 'active' && <p className="coach-goal-note">{copy.latestConfirmation}</p>}
    {result?.outcome === 'not_reached' && <p className="coach-goal-evidence">{copy.fromCaloriRecords}</p>}
    {insufficient && <p className="coach-goal-evidence">{copy.insufficientEvidence}</p>}
    {goal.status === 'cancelled' ? <p className="coach-goal-evidence">{copy.cancelledWithoutResult}</p>
      : progress?.phase === 'not_started' ? null
        : registered === null || percent === null ? <p className="coach-goal-evidence">{copy.incompletePeriod}</p> : <>
      {(!insufficient || registered > 0) && <div className="coach-goal-progress">
        <div className="coach-goal-count"><strong>{formatNumber(language, registered)}/{formatNumber(language, goal.target)}</strong>
          <span>{insufficient
            ? translatePlural(language, registered, copy.verifiable, { unit: translatePlural(language, registered, copy.units[goal.type]) })
            : interpolate(copy.recordedPercent, { unit, percent: percentLabel })}</span></div>
        {!insufficient && <progress max={100} value={Math.min(100, percent)} aria-label={interpolate(copy.progressLabel, { goal: label })}
          aria-valuetext={interpolate(copy.progressValue, {
            registered: formatNumber(language, registered), target: formatNumber(language, goal.target), unit, percent: percentLabel,
          })} />}
      </div>}
      <details className="coach-goal-coverage">
        <summary><CaretDown size={16} aria-hidden="true" />{copy.coverage.title}</summary>
        <p>{activity ? interpolate(copy.coverage.byActivity, { activity }) : copy.coverage.basis[goal.type]}</p>
        {result && <p>{copy.coverage.daysWithData}</p>}
        {unresolved > 0 && <p>{translatePlural(language, unresolved, copy.coverage.unresolved)}</p>}
        {progress?.phase === 'in_progress' && progress.remainingToRegister !== null && <p>{progress.remainingToRegister === 0 ? copy.coverage.reached
          : translatePlural(language, progress.remainingToRegister, copy.coverage.remaining[goal.type])}</p>}
        <p>{translatePlural(language, elapsedDays, copy.coverage.observed[goal.type], { observed: formatNumber(language, observedDays) })}</p>
      </details>
    </>}
    {children}
  </article>;
}

export function CoachGoalCards({ resource, history, today, type, limit, children }: {
  resource: CoachGoalsResource; history: HabitDay[]; today: string; type?: CoachGoal['type']; limit?: number; children?: ReactNode;
}) {
  if (resource.status === 'loading') return <p className="coach-goal-feedback" role="status">Cargando objetivos…</p>;
  if (resource.status === 'disabled') return <p className="coach-goal-feedback" role="status">Los objetivos persistentes todavía no están habilitados.</p>;
  if (resource.status === 'error') return <div className="coach-goal-feedback">
    <p role="alert">{resource.error || 'No se pudo consultar la lista de objetivos.'}</p>
    <button type="button" className="coach-goal-control" onClick={() => { void resource.reload(); }}>Volver a consultar</button>
  </div>;
  const goals = resource.goals.filter(goal => (!limit || goal.status === 'active') && (!type || goal.type === type));
  return <div className="coach-goal-list">
    <p className="coach-goal-note">Progreso actual · registros al <time dateTime={today}>{coachGoalDateLabel(today)}</time></p>
    {!goals.length && <p className="coach-goal-feedback">No tenés objetivos {type === 'step_days' ? 'de pasos ' : type === 'workout_sessions' ? 'de entrenamiento ' : ''}aceptados{limit ? ' activos' : ''}.</p>}
    {goals.slice(0, limit).map(goal => <CoachGoalCard key={goal.id} goal={goal} history={history} today={today} />)}
    {(resource.hasMore || (limit && goals.length > limit)) && <p className="coach-goal-note">Mostramos una selección de tus objetivos. Consultá «Mis objetivos» para ver los disponibles.</p>}
    {children}
  </div>;
}
