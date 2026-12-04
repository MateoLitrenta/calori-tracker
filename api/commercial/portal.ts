import { authorizePaddleRequest, paddleErrorResponse, paddleReply } from '../../server/paddle/client.ts';
import { openPaddlePortal } from '../../server/paddle/portal.ts';

export default {
  async fetch(request: Request): Promise<Response> {
    try {
      const { config, userId } = await authorizePaddleRequest(request);
      return paddleReply(await openPaddlePortal(config, userId));
    } catch (error) { return paddleErrorResponse(request, error, 'paddle_portal_unavailable'); }
  },
};
