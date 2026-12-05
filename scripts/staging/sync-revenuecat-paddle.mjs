import { setTimeout as wait } from 'node:timers/promises';
import { paddleEntityId } from '../../server/paddle/client.ts';
import { getRevenueCatPaddleKey, syncRevenueCatPaddleSubscription } from '../../server/paddle/revenuecatSync.ts';

const [ack, selection, ...extra] = process.argv.slice(2);
const key = getRevenueCatPaddleKey();
const watch = selection === '--watch';
const subscriptionId = watch ? undefined : selection;
if (ack !== '--ack-local-sandbox' || extra.length || !key || !process.env.SUPABASE_AI_SECRET_KEY ||
  (subscriptionId !== undefined && !paddleEntityId(subscriptionId, 'sub'))) {
  console.error('Uso: node --env-file=<archivo privado> scripts/staging/sync-revenuecat-paddle.mjs --ack-local-sandbox [sub_… | --watch]');
  process.exitCode = 2;
} else {
  do {
    const totals = { synced: 0, retry: 0, stale: 0 };
    try {
      for (let jobs = 0; jobs < (subscriptionId ? 1 : 20); jobs += 1) {
        const result = await syncRevenueCatPaddleSubscription(key, subscriptionId);
        if (result === 'empty') break;
        totals[result] += 1;
      }
      if (!watch || Object.values(totals).some(Boolean)) console.log(JSON.stringify(totals));
      if (!watch && (totals.retry || totals.stale)) process.exitCode = 1;
    } catch {
      console.error('La sincronización de RevenueCat Sandbox se interrumpió. La base conserva los intentos pendientes.');
      if (!watch) process.exitCode = 1;
    }
    if (watch) await wait(30_000);
  } while (watch);
}
