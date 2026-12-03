import { coachDates } from './coachDates.ts';
import type { HabitDay } from './coachContextContract.ts';
import type { DailyRecordsMap } from '../types/index.ts';
import { classifyGoalActivity, isWorkoutGoalActivity, type WorkoutGoalActivity } from './workoutCategories.ts';
export { classifyGoalActivity, WORKOUT_GOAL_ACTIVITIES, type WorkoutGoalActivity } from './workoutCategories.ts';

export type CoachGoalType = 'workout_sessions' | 'step_days';
export interface CoachGoalValues {
  type: CoachGoalType; target: number; startDate: string; endDate: string; stepThreshold: number | null;
  activity?: WorkoutGoalActivity;
}
export type GoalOutcome = 'fulfilled' | 'not_reached' | 'insufficient_evidence';
export interface CoachGoalResult {
  outcome: GoalOutcome; closedAt: string; registered: number; observedDays: number; percentage: number;
  unresolvedEntries?: number;
}
export interface CoachGoal extends CoachGoalValues {
  id: string; status: 'active' | 'cancelled' | 'closed'; version: number; createdAt: string; updatedAt: string;
  result?: CoachGoalResult;
}
export interface CoachGoalProposal extends CoachGoalValues {
  operation: 'accept' | 'update' | 'cancel'; id: string; expectedVersion?: number;
}
const object = (value: unknown): Record<string, unknown> => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
export const isGoalId = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);
export function isGoalDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value < '0001-01-01') return false;
  const date = new Date(value + 'T12:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
export function goalDates(goal: Pick<CoachGoalValues, 'startDate' | 'endDate'>): string[] {
  const length = Math.round((Date.parse(goal.endDate + 'T12:00:00Z') - Date.parse(goal.startDate + 'T12:00:00Z')) / 86400000) + 1;
  return length > 0 && length <= 31 ? coachDates(goal.endDate, length) : [];
}

export const COACH_GOAL_TIME_ZONE = 'America/Argentina/Buenos_Aires';
const goalCalendar = new Intl.DateTimeFormat('sv-SE', {
  timeZone: COACH_GOAL_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
});
export const goalEffectiveToday = (now = new Date()) => goalCalendar.format(now);

export function goalPresetRange(preset: 'week' | 'month' | 'next_month', today: string) {
  if (preset === 'week') {
    const day = new Date(today + 'T12:00:00Z').getUTCDay();
    const offset = (day + 6) % 7;
    return { startDate: coachDates(today, 1, offset)[0], endDate: coachDates(today, 1, offset - 6)[0] };
  }
  const month = new Date(today.slice(0, 7) + '-01T12:00:00Z');
  if (preset === 'next_month') month.setUTCMonth(month.getUTCMonth() + 1);
  const startDate = month.toISOString().slice(0, 10);
  month.setUTCMonth(month.getUTCMonth() + 1, 0);
  return { startDate, endDate: month.toISOString().slice(0, 10) };
}

export function isGoalStartAllowed(goal: Pick<CoachGoalValues, 'startDate' | 'endDate'>, today: string) {
  if (!isGoalDate(today) || !goalDates(goal).length) return false;
  const earliest = [today.slice(0, 7) + '-01', coachDates(today)[0]].sort()[0];
  return goal.startDate >= earliest && goal.startDate <= coachDates(today, 1, -31)[0] && goal.endDate >= today;
}

export function parseGoalValues(value: unknown): CoachGoalValues | undefined {
  const goal = object(value);
  if (!isGoalDate(goal.startDate) || !isGoalDate(goal.endDate) || !Number.isSafeInteger(goal.target) || (goal.target as number) < 1) return;
  const dates = goalDates({ startDate: goal.startDate, endDate: goal.endDate });
  if (!dates.length) return;
  const activity = goal.activity;
  if (activity != null && !isWorkoutGoalActivity(activity)) return;
  if (goal.type === 'workout_sessions' && (goal.target as number) <= 31) {
    return { type: goal.type, target: goal.target as number, startDate: goal.startDate, endDate: goal.endDate, stepThreshold: null,
      ...(activity ? { activity } : {}) };
  }
  if (goal.type === 'step_days' && !activity && (goal.target as number) <= dates.length && Number.isSafeInteger(goal.stepThreshold)
    && (goal.stepThreshold as number) >= 100 && (goal.stepThreshold as number) <= 100000) {
    return { type: goal.type, target: goal.target as number, startDate: goal.startDate, endDate: goal.endDate, stepThreshold: goal.stepThreshold as number };
  }
}

function parseGoalResult(value: unknown, goal: CoachGoalValues): CoachGoalResult | undefined {
  const { outcome, closedAt, registered, observedDays, percentage, unresolvedEntries } = object(value);
  if ((outcome !== 'fulfilled' && outcome !== 'not_reached' && outcome !== 'insufficient_evidence') ||
    typeof closedAt !== 'string' || !Number.isFinite(Date.parse(closedAt)) ||
    typeof registered !== 'number' || !Number.isSafeInteger(registered) || registered < 0 ||
    typeof observedDays !== 'number' || !Number.isSafeInteger(observedDays) || observedDays < 0 ||
    observedDays > goalDates(goal).length ||
    (goal.type === 'step_days' && registered > observedDays) ||
    (outcome === 'fulfilled') !== (registered >= goal.target) ||
    (unresolvedEntries !== undefined && (typeof unresolvedEntries !== 'number' ||
      !Number.isSafeInteger(unresolvedEntries) || unresolvedEntries < 0 ||
      (outcome === 'not_reached' && unresolvedEntries !== 0) ||
      (outcome === 'insufficient_evidence' && unresolvedEntries === 0))) ||
    percentage !== Math.round(registered * 100 / goal.target)) return;
  return { outcome, closedAt, registered, observedDays, percentage,
    ...(unresolvedEntries === undefined ? {} : { unresolvedEntries: unresolvedEntries as number }) };
}

export function parseCoachGoal(value: unknown): CoachGoal | undefined {
  const goal = object(value), values = parseGoalValues(goal);
  if (!values || !isGoalId(goal.id) || !['active', 'cancelled', 'closed'].includes(goal.status as string)
    || !Number.isSafeInteger(goal.version) || (goal.version as number) < 1
    || typeof goal.createdAt !== 'string' || !Number.isFinite(Date.parse(goal.createdAt))
    || typeof goal.updatedAt !== 'string' || !Number.isFinite(Date.parse(goal.updatedAt))) return;
  const result = goal.status === 'closed' ? parseGoalResult(goal.result, values) : undefined;
  if (goal.status === 'closed' && !result) return;
  return { ...values, id: goal.id, status: goal.status as CoachGoal['status'], version: goal.version as number,
    createdAt: goal.createdAt, updatedAt: goal.updatedAt, ...(result ? { result } : {}) };
}

export function buildGoalHistory(records: DailyRecordsMap, today: string): HabitDay[] {
  return coachDates(today, 60).map(date => {
    const record = records[date];
    const workoutCategories: NonNullable<HabitDay['workoutCategories']> = {};
    for (const workout of record?.workouts ?? []) {
      const activity = classifyGoalActivity(workout.activity);
      if (activity) workoutCategories[activity] = (workoutCategories[activity] ?? 0) + 1;
    }
    return { date, workoutCategories, workoutCount: record?.workouts.length ?? 0, steps: record?.steps ?? 0,
      calories: null, expenditure: null, mealCount: 0, water: 0, weight: null, activities: [], omittedActivities: 0 };
  });
}
export function parseGoalProposal(value: unknown): CoachGoalProposal | undefined {
  const proposal = object(value), values = parseGoalValues(proposal);
  if (!values || !isGoalId(proposal.id) || !['accept', 'update', 'cancel'].includes(proposal.operation as string)) return;
  const operation = proposal.operation as CoachGoalProposal['operation'];
  if (operation !== 'accept' && (!Number.isSafeInteger(proposal.expectedVersion) || (proposal.expectedVersion as number) < 1)) return;
  return { ...values, operation, id: proposal.id, ...(operation !== 'accept' ? { expectedVersion: proposal.expectedVersion as number } : {}) };
}

// Only official persisted goals are accepted commitments. Missing days stay
// unknown; reaching a logged target is not proof of unrecorded behavior.
export function evaluateCoachGoal(goal: CoachGoal, history: HabitDay[], today: string) {
  const dates = goalDates(goal), elapsedDates = dates.filter(date => date <= today);
  const availableDates = new Set(history.map(day => day.date));
  const days = history.filter(day => elapsedDates.includes(day.date));
  const activity = goal.activity;
  const available = !!goal.result || (elapsedDates.every(date => availableDates.has(date)) &&
    (!activity || days.every(day => day.workoutCount === 0 || !!day.workoutCategories)));
  const workoutsOn = (day: HabitDay) => activity ? day.workoutCategories?.[activity] ?? 0 : day.workoutCount;
  const registered = goal.result?.registered ?? (goal.type === 'workout_sessions'
    ? days.reduce((sum, day) => sum + workoutsOn(day), 0)
    : days.filter(day => day.steps >= goal.stepThreshold!).length);
  const observedDays = goal.result?.observedDays ?? (goal.type === 'workout_sessions'
    ? days.filter(day => workoutsOn(day) > 0).length : days.filter(day => day.steps > 0).length);
  const elapsed = goal.result ? dates.length : elapsedDates.length;
  return { id: goal.id, type: goal.type, target: goal.target, stepThreshold: goal.stepThreshold,
    ...(activity ? { activity } : {}), ...(goal.result ? { result: goal.result } : {}),
    period: { startDate: goal.startDate, endDate: goal.endDate, days: dates.length },
    status: goal.status, version: goal.version, createdAt: goal.createdAt, updatedAt: goal.updatedAt,
    phase: goal.status === 'cancelled' ? 'cancelled' : goal.status === 'closed' || today > goal.endDate ? 'ended' : today < goal.startDate ? 'not_started' : 'in_progress',
    elapsedDays: elapsed, observedDays, unknownDays: elapsed - observedDays,
    registered: available ? registered : null,
    remainingToRegister: available ? Math.max(0, goal.target - registered) : null,
    classification: !available ? 'history_unavailable' : registered >= goal.target ? 'registered_target_reached' : 'recorded_progress_only',
    limitations: ['missing_records_do_not_confirm_noncompliance', goal.result ? 'finalized_snapshot' : 'current_day_is_provisional',
      'current_goal_revision_not_original_plan', ...(goal.type === 'step_days' ? ['positive_step_entries_only'] : [])] };
}

export function promisesGoalConfirmation(reply: string): boolean {
  const text = reply.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’‘]/g, "'");
  return text.split(/[.!?;\n]/).some(clause =>
    !/\b(?:no\s+(?:hay|quedan|quedaron|pude|recibi|prepare|podes|puedes|new|pending|proposals?)|(?:didn't|couldn't|can't|cannot|did not|could not)\s+(?:prepare|verify|find|receive))\b/.test(clause)
    && (/\b(?:podes|puedes|podras|se pueden)\s+(?:revisar y )?(?:confirmar|aceptar)(?:lo|la|los|las)?\s+(?:cada\b|amb[oa]s\b|los objetivos\b|las propuestas\b|por separado\b)/.test(clause)
      || /\b(?:confirma|acepta|revisa)\w*\b.{0,55}\b(?:boton(?:es)?|tarjetas?|por separado)\b/.test(clause)
      || /\b(?:objetivos?|metas?|propuestas?|tarjetas?)\b.{0,50}\b(?:para (?:confirmar|aceptar)|list[oa]s? para guardar|esperan (?:tu )?confirmacion)\b/.test(clause)
      || /\b(?:confirm|accept)\b.{0,55}\b(?:button|cards?|separately|individually)\b|\b(?:button|cards?)\b.{0,40}\b(?:confirm|accept)\b/.test(clause)
      || /\b(?:goals?|targets?|proposals?|cards?)\b.{0,50}\b(?:to (?:confirm|accept)|ready to save|awaiting (?:your )?confirmation)\b/.test(clause)
      || /\b(?:confirm|accept)\s+(?:each (?:goal|proposal)|both goals|the (?:goals?|proposals?))\b/.test(clause)));
}

export function isActionableCoachingQuery(messages: { role: string; text: string }[]): boolean {
  const users = messages.filter(message => message.role === 'user');
  const last = (users.at(-1)?.text ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (/\b(?:registra(?:me)?|anota(?:me)?|carga(?:me)?|agrega(?:me)?|guardar (?:esta|la) comida)\b/.test(last)
    || /\b(?:quiero|necesito|podes|puedes|podrias)\b.*\b(?:registrar|anotar|cargar|agregar)\b/.test(last)
    || /^(?:recien|acabo de|comi|cene|almorce|tome|bebi|entrene|jugue|hice|termine|me pese)\b/.test(last.trim())
    || /\b(?:log|record|add|save|track)\s+(?:(?:my|the|a|this|today's)\s+)?(?:meals?|breakfast|lunch|dinner|snack|workouts?|exercise|steps|water|weight)\b/.test(last)
    || /^i (?:just |already )?(?:ate|had|drank|played|worked out|ran|swam|walked|trained|weighed myself)\b/.test(last.trim())
    || /\b(?:calorie|caloric|energy) balance\b/.test(last)) return false;
  if (/\b(?:plan\w*|rutina|organiz\w*|objetivos?|recomenda\w*|mejor\w*|disponib\w*|equipamiento|experiencia|prefer\w*|cambiemos|cancel\w*)\b|\bquiero (?:entrenar|caminar|dejar de seguir)\b|como me fue|solo (?:tengo|puedo)|\b(?:los|el) (?:lunes|martes|miercoles|jueves|viernes|sabados?|domingos?)\b.*\b(?:juego|puedo|dispongo|entreno)\b/.test(last)) return true;
  if (/\b(?:goals?|targets?|plans?|routines?|recommend\w*|suggest\w*|equipment|availability|preferences?)\b|\bi (?:want|need) to (?:train|walk|run|stop tracking)\b/.test(last)) return true;
  return (/^[¿\s]*(?:y\b|por que\b|si\b|dale\b|solo\b|cambi\w*\b|and\b|why\b|yes\b|sure\b|only\b|change\b)/.test(last)
    || /^(?:\d+\s*(?:minutos|min|dias|veces)|mancuernas|en casa|sin equipamiento)\b/.test(last.trim())) && users.length > 1
    ? isActionableCoachingQuery(users.slice(0, -1)) : false;
}
