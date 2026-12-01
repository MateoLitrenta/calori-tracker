import type { ReactNode } from 'react';
import { Barbell, CaretDown, Footprints } from '@phosphor-icons/react';
import type { HabitDay } from '../utils/coachContextContract';
import { evaluateCoachGoal, type CoachGoal } from '../utils/coachGoals';
import type { CoachGoalsResource } from '../hooks/useCoachGoals';
import { coachGoalDateLabel, goalLabel } from '../utils/coachGoalPresentation';
import './CoachGoals.css';

export function CoachGoalPeriod({ startDate, endDate }: Pick<CoachGoal, 'startDate' | 'endDate'>) {
  return <p className="coach-goal-period">
    <time dateTime={startDate}>{coachGoalDateLabel(startDate)}</time>
    {endDate !== startDate && <> – <time dateTime={endDate}>{coachGoalDateLabel(endDate)}</time></>}
  </p>;
}

export default function CoachGoalCard({ goal, history, today, children }: {
  goal: CoachGoal; history: HabitDay[]; today: string; children?: ReactNode;
}) {
  const progress = evaluateCoachGoal(goal, history, today);
  const workout = goal.type === 'workout_sessions';
  const percent = progress.registered === null ? null : Math.round(progress.registered / goal.target * 100);
  const exceeded = progress.registered !== null && progress.registered > goal.target;
  const reached = progress.classification === 'registered_target_reached';
  const unit = workout ? 'sesiones' : 'días';
  const Icon = workout ? Barbell : Footprints;
  const state = goal.status === 'cancelled' ? 'Cancelado' : progress.classification === 'history_unavailable' ? 'Progreso no disponible'
    : reached ? exceeded ? 'Meta superada' : 'Meta alcanzada'
      : progress.phase === 'ended' ? 'Período finalizado' : progress.phase === 'not_started' ? 'Por empezar' : 'En curso';
  return <article className="coach-goal-card" aria-label={goalLabel(goal)}>
    <div className="coach-goal-top">
      <span className="coach-goal-kind"><Icon size={18} aria-hidden="true" />{workout ? 'Entrenamiento' : 'Pasos'}</span>
      <span className="coach-goal-state" data-reached={(goal.status !== 'cancelled' && reached) || undefined}>{state}</span>
    </div>
    <h3 data-goal-id={children ? goal.id : undefined} tabIndex={children ? -1 : undefined}>{goalLabel(goal)}</h3>
    <CoachGoalPeriod startDate={goal.startDate} endDate={goal.endDate} />
    {progress.registered === null || percent === null ? <p className="coach-goal-evidence">No hay registros verificables para evaluar todo este período.</p> : <>
      <div className="coach-goal-progress">
        <div className="coach-goal-count"><strong>{progress.registered}/{goal.target}</strong><span>{unit} con registros · {percent} %</span></div>
        <progress max={100} value={Math.min(100, percent)} aria-label={`Progreso de ${goalLabel(goal)}`}
          aria-valuetext={`${progress.registered} de ${goal.target} ${unit} · ${percent} %`} />
      </div>
      <details className="coach-goal-coverage">
        <summary><CaretDown size={16} aria-hidden="true" />Cobertura del registro</summary>
        <p>{workout ? 'El avance se calcula con los entrenamientos que registraste.' : 'El avance cuenta los días registrados en los que alcanzaste tu umbral de pasos.'}</p>
        <p>{progress.remainingToRegister === 0 ? 'Meta cubierta con tus registros.' : `Para alcanzar la meta según tus registros: ${progress.remainingToRegister} ${progress.remainingToRegister === 1 ? goal.type === 'workout_sessions' ? 'sesión' : 'día' : unit}.`}</p>
        <p>{progress.observedDays} de {progress.elapsedDays} {progress.elapsedDays === 1 ? 'día transcurrido' : 'días transcurridos'} con registros de {goal.type === 'workout_sessions' ? 'entrenamiento' : 'pasos'}.</p>
      </details>
    </>}
    {progress.phase === 'ended' && state !== 'Período finalizado' && <p className="coach-goal-note">Período finalizado.</p>}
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
