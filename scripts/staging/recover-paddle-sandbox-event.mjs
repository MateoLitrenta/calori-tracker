import { getPaddleSandboxConfig, paddleEntityId, paddleRequest, paddleRpc } from '../../server/paddle/client.ts';
import { recoverRecordedPaddleEvent } from '../../server/paddle/recovery.ts';

const [eventId, ack] = process.argv.slice(2);
const config = getPaddleSandboxConfig();
if (!config || !process.env.SUPABASE_AI_SECRET_KEY ||
    !paddleEntityId(eventId, 'evt') || ack !== '--ack-local-sandbox') {
  console.error('Uso: node --env-file=<archivo privado> scripts/staging/recover-paddle-sandbox-event.mjs evt_… --ack-local-sandbox');
  process.exitCode = 2;
} else {
  try {
    const outcome = await recoverRecordedPaddleEvent(eventId, path => paddleRequest(config, path), paddleRpc);
    console.log('Recuperación de Paddle Sandbox: ' + outcome);
    if (outcome !== 'applied' && outcome !== 'duplicate') process.exitCode = 1;
  } catch {
    // Do not emit provider response details, tokens or private configuration.
    console.error('La recuperación de Paddle Sandbox se interrumpió. Consultá el estado antes de reintentar.');
    process.exitCode = 1;
  }
}
