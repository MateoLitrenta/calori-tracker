import type { CoachGoalType } from '../utils/coachGoals.ts';
import { WORKOUT_GOAL_ACTIVITIES, type WorkoutGoalActivity } from '../utils/workoutCategories.ts';
import type { Catalog } from './language.ts';

type Plural = { one: string; other: string };

interface GoalPresentationMessages {
  activities: Record<WorkoutGoalActivity, string>;
  kind: Record<CoachGoalType, string>;
  labels: Record<CoachGoalType, Plural>;
  units: Record<CoachGoalType, Plural>;
  status: {
    cancelled: string; fulfilled: string; notReached: string; insufficient: string;
    scheduled: string; periodEnded: string; surpassed: string; reached: string; inProgress: string;
  };
  latestConfirmation: string;
  fromCaloriRecords: string;
  insufficientEvidence: string;
  cancelledWithoutResult: string;
  incompletePeriod: string;
  minimumPercent: string;
  verifiable: Plural;
  recordedPercent: string;
  progressLabel: string;
  progressValue: string;
  coverage: {
    title: string; byActivity: string; basis: Record<CoachGoalType, string>; daysWithData: string;
    unresolved: Plural; reached: string; remaining: Record<CoachGoalType, Plural>; observed: Record<CoachGoalType, Plural>;
  };
}

export const goalPresentation = {
  es: {
    activities: WORKOUT_GOAL_ACTIVITIES,
    kind: { workout_sessions: 'Entrenamiento', step_days: 'Pasos' },
    labels: {
      workout_sessions: { one: '{count} entrenamiento', other: '{count} entrenamientos' },
      step_days: { one: '{steps} pasos durante {count} día', other: '{steps} pasos durante {count} días' },
    },
    units: { workout_sessions: { one: 'sesión', other: 'sesiones' }, step_days: { one: 'día', other: 'días' } },
    status: {
      cancelled: 'Cancelado', fulfilled: 'Cumplido', notReached: 'No alcanzado', insufficient: 'Evidencia insuficiente',
      scheduled: 'Programado', periodEnded: 'Período finalizado', surpassed: 'Meta superada', reached: 'Meta alcanzada', inProgress: 'En progreso',
    },
    latestConfirmation: 'Última meta confirmada.', fromCaloriRecords: 'Según tus registros de Calori.',
    insufficientEvidence: 'Los registros del período no permiten verificar el resultado completo de la meta.',
    cancelledWithoutResult: 'Cancelado por vos, sin un resultado de cierre.',
    incompletePeriod: 'Evidencia insuficiente para evaluar todo el período.',
    minimumPercent: 'al menos {percent}', verifiable: { one: '{unit} verificable', other: '{unit} verificables' },
    recordedPercent: '{unit} con registros · {percent}', progressLabel: 'Progreso de {goal}',
    progressValue: '{registered} de {target} {unit} · {percent}',
    coverage: {
      title: 'Cobertura del registro', byActivity: 'Cuenta las sesiones registradas como {activity}.',
      basis: {
        workout_sessions: 'El avance se calcula con los entrenamientos que registraste.',
        step_days: 'El avance cuenta los días registrados en los que alcanzaste tu umbral de pasos.',
      },
      daysWithData: 'La cobertura muestra los días con datos. Los días sin registros en Calori no indican qué hiciste fuera de la app.',
      unresolved: {
        one: 'Hay {count} registro que no se pudo verificar para esta meta.',
        other: 'Hay {count} registros que no se pudieron verificar para esta meta.',
      },
      reached: 'Meta cubierta con tus registros. El conteo continúa hasta el cierre.',
      remaining: {
        workout_sessions: { one: 'Para alcanzar la meta según tus registros: {count} sesión.', other: 'Para alcanzar la meta según tus registros: {count} sesiones.' },
        step_days: { one: 'Para alcanzar la meta según tus registros: {count} día.', other: 'Para alcanzar la meta según tus registros: {count} días.' },
      },
      observed: {
        workout_sessions: { one: '{observed} de {count} día transcurrido con registros de entrenamiento.', other: '{observed} de {count} días transcurridos con registros de entrenamiento.' },
        step_days: { one: '{observed} de {count} día transcurrido con registros de pasos.', other: '{observed} de {count} días transcurridos con registros de pasos.' },
      },
    },
  },
  en: {
    activities: { gym: 'Gym', football: 'Soccer', running: 'Running', swimming: 'Swimming', walking: 'Walking' },
    kind: { workout_sessions: 'Workout', step_days: 'Steps' },
    labels: {
      workout_sessions: { one: '{count} workout', other: '{count} workouts' },
      step_days: { one: '{steps} steps for {count} day', other: '{steps} steps for {count} days' },
    },
    units: { workout_sessions: { one: 'session', other: 'sessions' }, step_days: { one: 'day', other: 'days' } },
    status: {
      cancelled: 'Canceled', fulfilled: 'Achieved', notReached: 'Not reached', insufficient: 'Insufficient data',
      scheduled: 'Scheduled', periodEnded: 'Period ended', surpassed: 'Goal exceeded', reached: 'Goal reached', inProgress: 'In progress',
    },
    latestConfirmation: 'Last confirmed goal.', fromCaloriRecords: 'Based on your Calori records.',
    insufficientEvidence: 'The records for this period don’t establish the full result.',
    cancelledWithoutResult: 'You canceled this goal before it had a final result.',
    incompletePeriod: 'There isn’t enough data to assess the entire period.',
    minimumPercent: 'at least {percent}', verifiable: { one: 'verifiable {unit}', other: 'verifiable {unit}' },
    recordedPercent: 'logged {unit} · {percent}', progressLabel: 'Progress for {goal}',
    progressValue: '{registered} of {target} {unit} · {percent}',
    coverage: {
      title: 'Log coverage', byActivity: 'Counts sessions logged under {activity}.',
      basis: {
        workout_sessions: 'Progress comes from the workouts you logged.',
        step_days: 'Progress counts logged days when you reached your step target.',
      },
      daysWithData: 'Coverage shows the days with data. Days without Calori records don’t tell us what you did outside the app.',
      unresolved: {
        one: '{count} record couldn’t be verified for this goal.', other: '{count} records couldn’t be verified for this goal.',
      },
      reached: 'Your records cover the target. Calori keeps counting until the end of the period.',
      remaining: {
        workout_sessions: { one: '{count} logged session to go.', other: '{count} logged sessions to go.' },
        step_days: { one: '{count} logged day to go.', other: '{count} logged days to go.' },
      },
      observed: {
        workout_sessions: { one: '{observed} of {count} elapsed day with workout logs.', other: '{observed} of {count} elapsed days with workout logs.' },
        step_days: { one: '{observed} of {count} elapsed day with step records.', other: '{observed} of {count} elapsed days with step records.' },
      },
    },
  },
} as const satisfies Catalog<GoalPresentationMessages>;
