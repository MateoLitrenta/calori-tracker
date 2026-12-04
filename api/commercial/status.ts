import { authenticateAIRequest, aiErrorResponse, AIError } from '../../server/aiSecurity.ts';
import { getCommercialStatus } from '../../server/commercial.ts';

export default {
  async fetch(request: Request): Promise<Response> {
    try {
      if (request.method !== 'GET') throw new AIError('method_not_allowed', 405, 'Método no permitido.');
      const userId = await authenticateAIRequest(request);
      const language = new URL(request.url).searchParams.get('lang') === 'en' ? 'en' : 'es';
      return Response.json(await getCommercialStatus(userId, language), { headers: { 'Cache-Control': 'no-store' } });
    } catch (error) { return aiErrorResponse(error); }
  },
};
