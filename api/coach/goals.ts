import { authenticateAIRequest, aiErrorResponse, AIError, readAIRequest } from '../../server/aiSecurity.ts';
import { coachGoalsEnabled, readCoachGoalHistory, readCoachGoals, regularizeCoachGoals, saveCoachGoal } from '../../server/coachGoals.ts';
import { goalEffectiveToday, isGoalDate } from '../../src/utils/coachGoals.ts';

export default { async fetch(request: Request): Promise<Response> {
  try {
    if (!['GET', 'POST'].includes(request.method)) throw new AIError('method_not_allowed', 405, 'Método no permitido.');
    const userId = await authenticateAIRequest(request);
    if (!coachGoalsEnabled()) throw new AIError('goals_disabled', 503, 'Los objetivos persistentes todavía no están habilitados.');
    const result = request.method === 'GET' ? await (async () => {
      const params = new URL(request.url).searchParams;
      const view = params.get('view');
      const filter = params.get('filter') ?? 'all';
      const rawOffset = params.get('offset') ?? '0';
      const offset = Number(rawOffset);
      if (view !== null && view !== 'history' || filter !== 'all' && filter !== 'fulfilled' && filter !== 'not_reached'
        || !/^\d+$/.test(rawOffset) || !Number.isSafeInteger(offset)) {
        throw new AIError('invalid_goal', 400, 'Filtro de objetivos inválido.');
      }
      await regularizeCoachGoals(request);
      return view === 'history' ? readCoachGoalHistory(request, userId, filter, offset) : readCoachGoals(request, userId, true);
    })() : await (async () => {
      if (Number(request.headers.get('Content-Length')) > 4096) throw new AIError('invalid_goal', 400, 'Solicitud de objetivo demasiado grande.');
      const body = await readAIRequest(request) as { today?: unknown; proposal?: unknown };
      if (!body || typeof body !== 'object' || JSON.stringify(body).length > 4096 ||
        (body.today !== undefined && !isGoalDate(body.today))) {
        throw new AIError('invalid_goal', 400, 'Solicitud de objetivo inválida.');
      }
      await regularizeCoachGoals(request);
      return { goal: await saveCoachGoal(request, userId, body.proposal, goalEffectiveToday()) };
    })();
    return Response.json(result, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) { return aiErrorResponse(error); }
} };
