import { supabase } from '../lib/supabase.ts';
import { commercialCopy } from '../i18n/commercial.ts';
import { parseCoachGoal, parseGoalProposal, type CoachGoalProposal } from '../utils/coachGoals.ts';
import { requestCaloriApi } from '../lib/caloriApi.ts';

export class CoachGoalsError extends Error {
  code: string;
  constructor(message: string, code: string) { super(message); this.code = code; }
}

export type CoachGoalHistoryFilter = 'all' | 'fulfilled' | 'not_reached';

async function fetchGoalsPage(expectedUserId: string, path: string) {
  const session = async () => {
    try {
      const { data, error } = await supabase.auth.getSession();
      if (error || !data.session?.access_token || data.session.user?.id !== expectedUserId) throw new Error();
      return data.session.access_token;
    } catch { throw new CoachGoalsError('Tu sesión cambió o no pudo verificarse. Volvé a abrir tus objetivos.', 'unauthorized'); }
  };
  const token = await session();
  const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 10000);
  try {
    const response = await requestCaloriApi(path, { signal: controller.signal, cache: 'no-store', timeoutMs: 10_000,
      headers: { Authorization: `Bearer ${token}` } });
    const payload = await response.json().catch(() => undefined);
    await session(); // Do not publish a response received after an account change.
    if (response.status === 503 && payload?.code === 'goals_disabled') {
      throw new CoachGoalsError('Los objetivos persistentes todavía no están habilitados.', 'goals_disabled');
    }
    if (!response.ok) throw new Error();
    if (!Array.isArray(payload?.goals) || payload.goals.length > 12 || typeof payload.hasMore !== 'boolean') throw new Error();
    const goals = payload.goals.map(parseCoachGoal);
    if (goals.some((goal: ReturnType<typeof parseCoachGoal>) => !goal) || new Set(goals.map((goal: NonNullable<ReturnType<typeof parseCoachGoal>>) => goal.id)).size !== goals.length) throw new Error();
    return { goals: goals as NonNullable<ReturnType<typeof parseCoachGoal>>[], hasMore: payload.hasMore as boolean,
      completedCount: payload.completedCount as unknown };
  } catch (error) {
    if (error instanceof CoachGoalsError) throw error;
    throw new CoachGoalsError('No pudimos consultar tus objetivos. Intentá nuevamente.', 'goals_unavailable');
  } finally { clearTimeout(timer); }
}

export async function fetchCoachGoals(expectedUserId: string) {
  const { goals, hasMore } = await fetchGoalsPage(expectedUserId, '/api/coach/goals');
  return { goals, hasMore };
}

export async function fetchCoachGoalHistory(expectedUserId: string, filter: CoachGoalHistoryFilter, offset: number) {
  const query = new URLSearchParams({ view: 'history', filter, offset: String(offset) });
  const page = await fetchGoalsPage(expectedUserId, '/api/coach/goals?' + query);
  if (typeof page.completedCount !== 'number' || !Number.isSafeInteger(page.completedCount) || page.completedCount < 0 ||
    (page.hasMore && !page.goals.length) ||
    page.goals.some(goal => goal.status === 'active' || (filter !== 'all' && goal.result?.outcome !== filter)))
    throw new CoachGoalsError('No pudimos verificar tu historial de objetivos. Intentá nuevamente.', 'goals_unavailable');
  return { ...page, completedCount: page.completedCount };
}

export async function confirmCoachGoal(proposal: CoachGoalProposal, today: string, expectedUserId: string) {
  const safe = parseGoalProposal(proposal);
  if (!safe) throw new Error('Revisá el objetivo antes de confirmar.');
  let accessToken: string;
  try {
    const { data, error } = await supabase.auth.getSession();
    if (error || !data.session?.access_token || data.session.user?.id !== expectedUserId) throw new Error();
    accessToken = data.session.access_token;
  } catch { throw new Error('Tu sesión cambió o no pudo verificarse. Volvé a consultar el objetivo antes de confirmar.'); }
  const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 30000);
  try {
    const response = await requestCaloriApi('/api/coach/goals', { method: 'POST', signal: controller.signal, timeoutMs: 30_000,
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ today, proposal: safe }) });
    const payload = await response.json().catch(() => undefined);
    if (response.status === 403 && payload?.code === 'commercial_active_goal_limit') {
      throw new CoachGoalsError(commercialCopy.es.errors.commercial_active_goal_limit, payload.code);
    }
    if (!response.ok) throw new CoachGoalsError(response.status === 409
      ? 'El objetivo cambió o ya existe. Consultalo nuevamente antes de confirmar.'
      : response.status === 401 ? 'Tu sesión expiró. Volvé a iniciar sesión.'
        : 'No se pudo guardar el objetivo. No se confirmó ningún cambio; intentá nuevamente.',
      response.status === 409 ? 'goal_conflict' : response.status === 401 ? 'unauthorized' : 'goals_unavailable');
    const goal = parseCoachGoal(payload?.goal);
    if (!goal || goal.id !== safe.id || goal.activity !== safe.activity || (safe.expectedVersion !== undefined && goal.version !== safe.expectedVersion + 1)
      || (safe.operation === 'cancel' ? goal.status !== 'cancelled'
      : (goal.status !== 'active' && (safe.operation !== 'accept' || goal.status !== 'closed'))
        || goal.type !== safe.type || goal.target !== safe.target || goal.stepThreshold !== safe.stepThreshold
        || goal.startDate !== safe.startDate || goal.endDate !== safe.endDate)) throw new Error('El servidor no confirmó el objetivo. Consultalo antes de reintentar.');
    return goal;
  } catch (error) {
    if (error instanceof CoachGoalsError) throw error;
    if (error instanceof Error && (error.message.startsWith('El objetivo') || error.message.startsWith('Tu sesión')
      || error.message.startsWith('No se pudo') || error.message.startsWith('El servidor'))) throw error;
    throw new Error('No se pudo confirmar el guardado. Consultá tus objetivos antes de reintentar.');
  } finally { clearTimeout(timer); }
}
