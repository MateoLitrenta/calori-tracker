import { matchesGoalReceipt } from '../src/lib/coachGoalReceipt.ts';
import { randomUUID } from 'node:crypto';
import { apiFetch, apiSupabase, mobileStagingContext } from './mobileStagingContext.ts';
import { AIError } from './aiSecurity.ts';
import { coachDates } from '../src/utils/coachDates.ts';
import { classifyGoalActivity, isGoalDate, isGoalId, isGoalStartAllowed, parseCoachGoal, parseGoalProposal, parseGoalValues,
  type CoachGoal, type CoachGoalProposal } from '../src/utils/coachGoals.ts';
import type { HabitDay } from '../src/utils/coachContextContract.ts';

export const coachGoalsEnabled = () => Boolean(mobileStagingContext()) || process.env.AI_COACH_GOALS_ENABLED === 'true';
const unavailable = () => new AIError('goals_unavailable', 503, 'No pudimos consultar o guardar tus objetivos. Intentá nuevamente.');
const conflict = () => new AIError('goal_conflict', 409, 'El objetivo cambió o ya existe. Consultalo nuevamente antes de confirmar.');
const invalid = () => new AIError('invalid_goal', 400, 'Revisá el tipo, valor y período del objetivo.');
const select = 'id,user_id,type,target,step_threshold,start_date,end_date,status,version,created_at,updated_at,activity,outcome,closed_at,final_registered,final_observed_days,final_percent,final_unresolved_entries';
const pageSize = 12;
export type GoalHistoryFilter = 'all' | 'fulfilled' | 'not_reached';

function fromRow(row: Record<string, unknown>, userId: string): CoachGoal {
  const parsed = parseCoachGoal({ ...row, activity: row.activity ?? undefined, startDate: row.start_date, endDate: row.end_date,
    stepThreshold: row.step_threshold, createdAt: row.created_at, updatedAt: row.updated_at,
    ...(row.status === 'closed' ? { result: { outcome: row.outcome, closedAt: row.closed_at, registered: row.final_registered,
      observedDays: row.final_observed_days, percentage: row.final_percent, unresolvedEntries: row.final_unresolved_entries } } : {}) });
  if (row.user_id !== userId || !parsed) throw unavailable();
  return parsed;
}
async function goalData(request: Request, resource: string, query: string, options: RequestInit = {}, count = false) {
  const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 5000);
  try {
    // Use the verified user's JWT, never the AI service key: RLS remains active.
    const { supabaseUrl, publishableKey } = apiSupabase();
    const response = await apiFetch(`${supabaseUrl}/rest/v1/${resource}${query ? '?' + query : ''}`, { ...options, signal: controller.signal,
      headers: { apikey: publishableKey, Authorization: request.headers.get('Authorization')!,
        'Content-Type': 'application/json', Prefer: count ? 'count=exact' : 'return=representation', ...options.headers } });
    if (response.status === 409) throw conflict();
    if (response.status === 403 && resource === 'coach_goals' && ['POST', 'PATCH'].includes(options.method ?? '')) {
      const reason = await response.json().catch(() => null);
      if (reason?.code === 'PT403' && reason.message === 'commercial_active_goal_limit') {
        throw new AIError('commercial_active_goal_limit', 403, 'Tu plan no admite más objetivos activos.');
      }
    }
    if (response.status === 400 && resource === 'coach_goals' && ['POST', 'PATCH'].includes(options.method ?? '')) {
      const reason = await response.json().catch(() => null);
      if (reason?.code === '23514' && /Too many active goals|Immutable goal fields|An ended goal cannot be modified/.test(reason.message ?? '')) throw conflict();
      if (reason?.code === '23514') throw invalid();
    }
    if (!response.ok) throw unavailable();
    const data: unknown = await response.json();
    const total = Number(response.headers.get('Content-Range')?.match(/\/(\d+)$/)?.[1]);
    if (count && (!Number.isSafeInteger(total) || total < 0)) throw unavailable();
    return { data, total };
  } catch (error) { if (error instanceof AIError) throw error; throw unavailable(); }
  finally { clearTimeout(timer); }
}

function goalRows(data: unknown): Record<string, unknown>[] {
  if (!Array.isArray(data) || data.some(row => !row || typeof row !== 'object' || Array.isArray(row))) throw unavailable();
  return data;
}

async function requestGoals(request: Request, query: string, options: RequestInit = {}, resource = 'coach_goals', complete = false) {
  const { data, total } = await goalData(request, resource, query, options, complete);
  const rows = goalRows(data);
  if (complete && total !== rows.length) throw unavailable();
  return rows;
}

export async function regularizeCoachGoals(request: Request) {
  const { data } = await goalData(request, 'rpc/regularize_coach_goals', '', { method: 'POST', body: '{}' });
  if (typeof data !== 'number' || !Number.isSafeInteger(data) || data < 0) throw unavailable();
}

export async function readCoachGoals(request: Request, userId: string, activeOnly = false, activeOn?: string) {
  if (activeOn !== undefined && !isGoalDate(activeOn)) throw unavailable();
  const active = activeOnly ? '&status=eq.active' + (activeOn ? `&end_date=gte.${activeOn}` : '') : '';
  const rows = await requestGoals(request, `select=${select}&user_id=eq.${userId}${active}&order=status.asc,end_date.desc,created_at.desc,id.desc&limit=${pageSize + 1}`);
  return { goals: rows.slice(0, pageSize).map(row => fromRow(row, userId)), hasMore: rows.length > pageSize };
}

export async function hasCoachGoals(request: Request, userId: string, ids: string[]) {
  // A saved creation remains consumed even after cancellation or closure.
  if (!ids.length || ids.length > 8 || !ids.every(isGoalId)) throw unavailable();
  const rows = await requestGoals(request, `select=id,user_id&user_id=eq.${userId}&id=in.(${ids.join(',')})&limit=${ids.length}`);
  if (rows.some(row => row.user_id !== userId || !isGoalId(row.id) || !ids.includes(row.id))) throw unavailable();
  return rows.length > 0;
}

export async function readCoachGoalHistory(request: Request, userId: string, filter: GoalHistoryFilter, offset: number) {
  const owner = `user_id=eq.${userId}`;
  const match = filter === 'all' ? 'status=in.(closed,cancelled)' : `status=eq.closed&outcome=eq.${filter}`;
  const [rows, fulfilled] = await Promise.all([
    requestGoals(request, `select=${select}&${owner}&${match}&order=archive_date.desc,created_at.desc,id.desc&offset=${offset}&limit=${pageSize + 1}`),
    goalData(request, 'coach_goals', `select=id&${owner}&status=eq.closed&outcome=eq.fulfilled&limit=1`, {}, true),
  ]);
  return { goals: rows.slice(0, pageSize).map(row => fromRow(row, userId)), hasMore: rows.length > pageSize, completedCount: fulfilled.total };
}

export async function readGoalActivity(request: Request, userId: string, today: string): Promise<HabitDay[]> {
  const dates = coachDates(today, 60);
  const owner = `user_id=eq.${userId}`;
  const span = (key: string) => `${key}=gte.${dates[0]}&${key}=lte.${today}`;
  const [logs, workouts] = await Promise.all([
    requestGoals(request, `select=date,user_id,steps&${owner}&${span('date')}&limit=61`, {}, 'daily_logs', true),
    requestGoals(request, `select=date,user_id,activity_name,daily_logs!inner(date,user_id)&${owner}&daily_logs.${owner}&${span('daily_logs.date')}&limit=1001`,
      {}, 'workouts', true),
  ]);
  if (logs.length > 60 || workouts.length > 1000) throw unavailable();
  const history = dates.map(date => ({ date, calories: null, expenditure: null, mealCount: 0, workoutCount: 0,
    steps: 0, water: 0, weight: null, activities: [], omittedActivities: 0, workoutCategories: {} } as HabitDay));
  const byDate = new Map(history.map(day => [day.date, day]));
  const seen = new Set();
  for (const log of logs) {
    const steps = log.steps === null ? 0 : log.steps;
    const day = isGoalDate(log.date) ? byDate.get(log.date) : undefined;
    if (!day || log.user_id !== userId || !Number.isSafeInteger(steps) || (steps as number) < 0 || seen.has(log.date)) throw unavailable();
    seen.add(log.date); day.steps = steps as number;
  }
  for (const workout of workouts) {
    const parent = workout.daily_logs as { date?: unknown; user_id?: unknown } | null;
    const day = isGoalDate(parent?.date) ? byDate.get(parent.date) : undefined;
    if (!day || workout.user_id !== userId || parent?.user_id !== userId) throw unavailable();
    // The journal day owns the workout date. Legacy rows may have no date.
    if (workout.date != null && workout.date !== day.date) continue;
    day.workoutCount++;
    const activity = classifyGoalActivity(workout.activity_name);
    if (activity) {
      const categories = day.workoutCategories ??= {};
      categories[activity] = (categories[activity] ?? 0) + 1;
    }
  }
  return history;
}

export function normalizeGoalSuggestion(value: unknown, today: string, goals: CoachGoal[]): CoachGoalProposal | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return;
  const suggested = value as Record<string, unknown>;
  if (suggested.operation === 'accept') {
    const values = parseGoalValues(suggested);
    if (!values || !isGoalStartAllowed(values, today)) return;
    return { ...values, id: randomUUID(), operation: 'accept' };
  }
  const existing = goals.find(goal => goal.id === suggested.id && goal.status === 'active' && goal.endDate >= today);
  if (!existing) return;
  if (suggested.operation === 'cancel') return { ...existing, operation: 'cancel', expectedVersion: existing.version };
  if (suggested.operation === 'update') {
    const values = parseGoalValues(suggested);
    if (!values || values.type !== existing.type || values.activity !== existing.activity
      || values.startDate !== existing.startDate || values.endDate !== existing.endDate) return;
    return { ...values, id: existing.id, operation: 'update', expectedVersion: existing.version };
  }
}
export async function saveCoachGoal(request: Request, userId: string, value: unknown, today: string): Promise<CoachGoal> {
  const proposal = parseGoalProposal(value);
  if (!proposal || !isGoalId(proposal.id)) throw invalid();
  const { operation, id, type, activity, target, startDate, endDate, stepThreshold, expectedVersion } = proposal;
  const receipt = (goal: CoachGoal) => {
    if (!matchesGoalReceipt(goal,proposal)) throw conflict();
    return goal;
  };
  const values = { type, activity: activity ?? null, target, start_date: startDate, end_date: endDate, step_threshold: stepThreshold };
  const sameScope = (goal: CoachGoal) => goal.type === type && goal.activity === activity && goal.startDate === startDate && goal.endDate === endDate;
  if (operation === 'accept') {
    const allowed = isGoalStartAllowed(proposal, today);
    if (allowed) {
      const rows = await requestGoals(request, `select=${select}&on_conflict=id`, { method: 'POST',
        headers: { Prefer: 'resolution=ignore-duplicates,return=representation' }, body: JSON.stringify({ ...values, id, user_id: userId }) });
      if (rows.length === 1) return receipt(fromRow(rows[0], userId));
    }
    const existing = await requestGoals(request, `select=${select}&user_id=eq.${userId}&id=eq.${id}&limit=1`);
    if (existing.length !== 1) throw allowed ? conflict() : invalid();
    return receipt(fromRow(existing[0], userId));
  }
  const match = `select=${select}&user_id=eq.${userId}&id=eq.${id}&status=eq.active&version=eq.${expectedVersion}`;
  const current = await requestGoals(request, match + '&limit=1');
  if (current.length !== 1) throw conflict();
  const before = fromRow(current[0], userId);
  if (before.id !== id || before.status !== 'active' || before.version !== expectedVersion) throw conflict();
  if (!sameScope(before) || (operation === 'cancel' && (target !== before.target || stepThreshold !== before.stepThreshold))) throw invalid();
  const rows = await requestGoals(request, match,
    { method: 'PATCH', body: JSON.stringify(operation === 'cancel' ? { status: 'cancelled' }
      : { target, step_threshold: stepThreshold }) });
  if (rows.length !== 1) throw conflict();
  return receipt(fromRow(rows[0], userId));
}
