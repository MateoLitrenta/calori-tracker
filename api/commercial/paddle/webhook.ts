import { handlePaddleWebhook } from '../../../server/paddle/webhooks.ts';

export default {
  fetch(request: Request): Promise<Response> {
    return handlePaddleWebhook(request);
  },
};
