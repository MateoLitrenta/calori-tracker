import { authorizePaddleRequest, paddleErrorResponse, paddleReply, readCheckoutSelection } from '../../server/paddle/client.ts';
import { openPaddleCheckout } from '../../server/paddle/checkout.ts';

export default {
  async fetch(request: Request): Promise<Response> {
    try {
      const { config, userId } = await authorizePaddleRequest(request);
      return paddleReply(await openPaddleCheckout(config, userId, await readCheckoutSelection(request)));
    } catch (error) { return paddleErrorResponse(request, error, 'paddle_unavailable'); }
  },
};
