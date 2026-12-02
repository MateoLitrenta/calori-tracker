import type { ReactNode } from 'react';
import { Barbell, CaretDown, Footprints, Trophy } from '@phosphor-icons/react';
import type { HabitDay } from '../utils/coachContextContract';
import { evaluateCoachGoal, goalDates, WORKOUT_GOAL_ACTIVITIES, type CoachGoal } from '../utils/coachGoals';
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
  goal: CoachGoal; history?: HabitDay[]; today: string; children?: ReactNode;
}) {
  const progress = goal.status === 'active' && history ? evaluateCoachGoal(goal, history, today) : undefined;
  const result = goal.status === 'closed' ? goal.result : undefined;
  const workout = goal.type === 'workout_sessions';
  const registered = result?.registered ?? progress?.registered ?? null;
  const percent = result ? result.percentage : registered === null ? null : Math.round(registered / goal.target * 100);
  const reached = progress?.classification === 'registered_target_reached';
  const fulfilled = result?.outcome === 'fulfilled';
  const unit = workout ? 'sesiones' : 'días';
  const Icon = fulfilled ? Trophy : workout ? Barbell : Footprints;
  const state = goal.status === 'cancelled' ? 'Cancelado'
    : fulfilled ? 'Cumplido'
      : result?.outcome === 'not_reached' ? 'No alcanzado'
        : result?.outcome === 'insufficient_evidence' ? 'Evidencia insuficiente'
          : progress?.phase === 'not_started' ? 'Programado'
            : progress?.phase === 'ended' || goal.status === 'closed' ? 'Período finalizado'
              : reached ? registered !== null && registered > goal.target ? 'Meta superada' : 'Meta alcanzada'
                : 'En progreso';
  const observedDays = result?.observedDays ?? progress?.observedDays ?? 0;
  const elapsedDays = result ? goalDates(goal).length : progress?.elapsedDays ?? 0;
  const insufficient = result?.outcome === 'insufficient_evidence';
  const unresolved = result?.unresolvedEntries ?? 0;
  const percentLabel = fulfilled && unresolved > 0 ? `al menos ${percent} %` : `${percent} %`;
  return <article className="coach-goal-card" data-goal-result={result?.outcome ?? goal.status} aria-label={goalLabel(goal)}>
    <div className="coach-goal-top">
      <span className="coach-goal-kind"><Icon size={18} aria-hidden="true" />{goal.activity ? WORKOUT_GOAL_ACTIVITIES[goal.activity] : workout ? 'Entrenamiento' : 'Pasos'}</span>
      <span className="coach-goal-state" data-reached={fulfilled || reached || undefined}>{state}</span>
    </div>
    <h3 data-goal-id={children ? goal.id : undefined} tabIndex={children ? -1 : undefined}>{goalLabel(goal)}</h3>
    <CoachGoalPeriod startDate={goal.startDate} endDate={goal.endDate} />
    {goal.status !== 'active' && <p className="coach-goal-note">Última meta confirmada.</p>}
    {result?.outcome === 'not_reached' && <p className="coach-goal-evidence">Según tus registros de Calori.</p>}
    {insufficient && <p className="coach-goal-evidence">Los registros del período no permiten verificar el resultado completo de la meta.</p>}
    {goal.status === 'cancelled' ? <p className="coach-goal-evidence">Cancelado por vos, sin un resultado de cierre.</p>
      : progress?.phase === 'not_started' ? null
        : registered === null || percent === null ? <p className="coach-goal-evidence">Evidencia insuficiente para evaluar todo el período.</p> : <>
      {(!insufficient || registered > 0) && <div className="coach-goal-progress">
        <div className="coach-goal-count"><strong>{registered}/{goal.target}</strong>
          <span>{insufficient ? `${unit} verificables` : `${unit} con registros · ${percentLabel}`}</span></div>
        {!insufficient && <progress max={100} value={Math.min(100, percent)} aria-label={`Progreso de ${goalLabel(goal)}`}
          aria-valuetext={`${registered} de ${goal.target} ${unit} · ${percentLabel}`} />}
      </div>}
      <details className="coach-goal-coverage">
        <summary><CaretDown size={16} aria-hidden="true" />Cobertura del registro</summary>
        <p>{goal.activity ? `Cuenta las sesiones registradas como ${WORKOUT_GOAL_ACTIVITIES[goal.activity]}.`
          : workout ? 'El avance se calcula con los entrenamientos que registraste.' : 'El avance cuenta los días registrados en los que alcanzaste tu umbral de pasos.'}</p>
        {result && <p>La cobertura muestra los días con datos. Los días sin registros en Calori no indican qué hiciste fuera de la app.</p>}
        {unresolved > 0 && <p>{unresolved === 1 ? 'Hay 1 registro que no se pudo verificar para esta meta.'
          : `Hay ${unresolved} registros que no se pudieron verificar para esta meta.`}</p>}
        {progress?.phase === 'in_progress' && <p>{progress.remainingToRegister === 0 ? 'Meta cubierta con tus registros. El conteo continúa hasta el cierre.'
          : `Para alcanzar la meta según tus registros: ${progress.remainingToRegister} ${progress.remainingToRegister === 1 ? workout ? 'sesión' : 'día' : unit}.`}</p>}
        <p>{observedDays} de {elapsedDays} {elapsedDays === 1 ? 'día transcurrido' : 'días transcurridos'} con registros de {workout ? 'entrenamiento' : 'pasos'}.</p>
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
