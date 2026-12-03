import type { Catalog } from './language.ts';

const es = {
  title: 'Mis objetivos', through: 'Registros al', progressThrough: 'Progreso actual · registros al',
  loading: 'Cargando objetivos…', disabled: 'Los objetivos persistentes todavía no están habilitados.',
  loadFailed: 'No se pudo consultar la lista de objetivos.', retry: 'Volver a consultar',
  activeOnly: {
    all: 'No tenés objetivos aceptados activos.', step_days: 'No tenés objetivos de pasos aceptados activos.',
    workout_sessions: 'No tenés objetivos de entrenamiento aceptados activos.',
  },
  empty: {
    all: 'No tenés objetivos aceptados.', step_days: 'No tenés objetivos de pasos aceptados.',
    workout_sessions: 'No tenés objetivos de entrenamiento aceptados.',
  },
  preview: 'Mostramos una selección de tus objetivos. Consultá «Mis objetivos» para ver los disponibles.',
  invalid: 'Revisá la meta y el umbral de pasos.', same: 'Ingresá una meta diferente antes de continuar.',
  cancelled: 'Objetivo cancelado.', saved: 'Objetivo guardado.', updated: 'Objetivo actualizado.',
  saveFailed: 'No se pudo guardar el objetivo.', conflict: 'El objetivo cambió. Volvé a consultarlo antes de confirmar.',
  stale: 'El objetivo requiere una nueva consulta antes de confirmar.', backToGoals: 'Volver a objetivos',
  beforeAfter: 'Antes: {before}. Nueva meta: {after}.', edit: 'Editar objetivo', currentTarget: 'Meta actual: {target}.',
  target: { workout_sessions: 'Nueva meta (sesiones)', step_days: 'Nueva meta (días)' },
  stepsPerDay: 'Pasos por día', review: 'Revisar cambio', back: 'Volver', create: 'Nuevo objetivo', refresh: 'Actualizar lista',
  noneCurrent: 'No tenés objetivos programados o en curso.', suggest: 'Creá una meta acá o planteala en el Coach.', cancel: 'Cancelar objetivo',
} as const;

type StringShape<T> = T extends string ? string : { [Key in keyof T]: StringShape<T[Key]> };
type Messages = StringShape<typeof es>;

const en = {
  title: 'My goals', through: 'Records through', progressThrough: 'Current progress · records through',
  loading: 'Loading goals…', disabled: 'Saved goals aren’t available yet.',
  loadFailed: 'We couldn’t load your goals.', retry: 'Try again',
  activeOnly: {
    all: 'You have no active confirmed goals.', step_days: 'You have no active confirmed step goals.',
    workout_sessions: 'You have no active confirmed workout goals.',
  },
  empty: {
    all: 'You have no confirmed goals.', step_days: 'You have no confirmed step goals.',
    workout_sessions: 'You have no confirmed workout goals.',
  },
  preview: 'You’re seeing a selection of your goals. Open My goals to see all available goals.',
  invalid: 'Check the target and step threshold.', same: 'Enter a different target before continuing.',
  cancelled: 'Goal canceled.', saved: 'Goal saved.', updated: 'Goal updated.',
  saveFailed: 'We couldn’t save the goal.', conflict: 'The goal changed. Reload it before confirming.',
  stale: 'Reload the goal before confirming.', backToGoals: 'Back to goals',
  beforeAfter: 'Before: {before}. New target: {after}.', edit: 'Edit goal', currentTarget: 'Current target: {target}.',
  target: { workout_sessions: 'New target (sessions)', step_days: 'New target (days)' },
  stepsPerDay: 'Steps per day', review: 'Review change', back: 'Back', create: 'New goal', refresh: 'Refresh list',
  noneCurrent: 'You have no scheduled or active goals.', suggest: 'Set a goal here or bring it up with Coach.', cancel: 'Cancel goal',
} as const satisfies Messages;

export const coachGoals = { es, en } satisfies Catalog<Messages>;
