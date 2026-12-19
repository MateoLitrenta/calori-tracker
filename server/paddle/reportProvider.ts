import {
  isPaddleSandboxLaboratory, paddleEntityId, paddleObject, paddleReadEnvelope, PaddleRequestError,
} from './client.ts';
import { isReconciledPaddleEvent } from './webhooks.ts';

type Entity = Record<string, unknown>;
type ReportConfig = { apiKey: string };
type ReportReferences = { transactionIds: string[]; subscriptionIds: string[] };
type ReportOptions = { wait?: (ms: number) => Promise<void> };
type CandidateEvent = {
  id: string;
  type: string;
  occurredAt: string;
  entityId: string;
  entityKind: 'txn' | 'sub' | 'adj';
  customerId: unknown;
  transactionId?: string;
  subscriptionId?: string;
};
type ProviderEvidence = {
  transactions: Entity[];
  subscriptions: Entity[];
  events: Entity[];
  complete: boolean;
};
const collectionIdentity = {
  '/transactions': { key: 'id', prefix: 'txn' },
  '/events': { key: 'event_id', prefix: 'evt' },
  '/adjustments': { key: 'id', prefix: 'adj' },
} as const;
type Collection = keyof typeof collectionIdentity;

const sandboxOrigin = 'https://sandbox-api.paddle.com';
const sandboxKey = /^pdl_sdbx_[A-Za-z0-9_]+$/;
const pageSize = 20;
const maxPages = 5;
const maxDetails = 60;
const maxRequests = 100;
const maxReadTimeMs = 45_000;
const maxRetryDelayMs = 5_000;
const dayMs = 24 * 60 * 60 * 1_000;
const eventRetentionMs = 90 * dayMs;

export function getPaddleReportConfig(): ReportConfig | null {
  const apiKey = process.env.CALORI_PADDLE_REPORT_API_KEY;
  const salesEnabled = process.env.CALORI_PADDLE_SANDBOX_SALES;
  if (!isPaddleSandboxLaboratory() || (salesEnabled !== undefined && salesEnabled !== 'false') ||
      !apiKey || !sandboxKey.test(apiKey)) return null;
  return { apiKey };
}

function boundary(value: string) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(value)) return null;
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) return null;
  const iso = new Date(timestamp).toISOString();
  return iso === value || iso.replace('.000Z', 'Z') === value ? iso : null;
}

function retryDelay(error: PaddleRequestError) {
  if (error.status !== 429) return error.status === 0 || error.status >= 500 ? 250 : null;
  const header = error.retryAfter?.trim();
  if (!header) return null;
  const milliseconds = /^\d+$/.test(header) ? Number(header) * 1000 : Date.parse(header) - Date.now();
  return Number.isFinite(milliseconds) && milliseconds <= maxRetryDelayMs ? Math.max(0, milliseconds) : null;
}

function nextCursor(value: unknown, path: Collection, lastId: unknown) {
  if (typeof value !== 'string' || value.length > 2048) return null;
  try {
    const next = new URL(value);
    const [after, ...duplicates] = next.searchParams.getAll('after');
    if (next.origin !== sandboxOrigin || next.pathname !== path || next.username || next.password ||
        next.hash || duplicates.length || !paddleEntityId(after, collectionIdentity[path].prefix) ||
        after !== lastId) return null;
    return after;
  } catch {
    return null;
  }
}

export async function readPaddleReportProvider(config: ReportConfig, customerId: string, from: string, to: string,
  local: ReportReferences, options: ReportOptions = {}): Promise<ProviderEvidence> {
  const evidence: ProviderEvidence = { transactions: [], subscriptions: [], events: [], complete: true };
  const markIncomplete = () => { evidence.complete = false; };
  const start = boundary(from);
  const end = boundary(to);
  if (!sandboxKey.test(config.apiKey) || !paddleEntityId(customerId, 'ctm') || !start || !end ||
      end <= start || Date.parse(end) - Date.parse(start) > 7 * dayMs ||
      !Array.isArray(local.transactionIds) || !Array.isArray(local.subscriptionIds)) {
    markIncomplete();
    return evidence;
  }
  const startsAt = Date.parse(start);
  const endsAt = Date.parse(end);
  const wait = options.wait ?? (ms => new Promise<void>(resolve => setTimeout(resolve, ms)));
  const readStarted = Date.now();
  const deadline = readStarted + maxReadTimeMs;
  let requests = 0;
  let halted = false;

  async function get(path: string, onNotFound?: () => void): Promise<Entity | undefined> {
    for (let attempt = 0; attempt < 2; attempt++) {
      if (halted || requests >= maxRequests || Date.now() >= deadline) break;
      requests++;
      try {
        return await paddleReadEnvelope(config, path);
      } catch (error) {
        if (!(error instanceof PaddleRequestError)) break;
        if (error.status === 404) onNotFound?.();
        const delay = attempt === 0 ? retryDelay(error) : null;
        if (delay === null || Date.now() + delay >= deadline) {
          // Paddle applies the cooldown across requests, so stop rather than try another endpoint.
          if (error.status === 429 || error.status === 401) halted = true;
          break;
        }
        await wait(delay);
        if (error.status === 429 && Date.now() >= deadline) halted = true;
      }
    }
    markIncomplete();
    return undefined;
  }

  async function list(path: Collection, filters: Record<string, string>, onRecord: (row: Entity, id: string) => void) {
    const parameters = new URLSearchParams({ ...filters, per_page: String(pageSize) });
    const seenIds = new Set<string>();
    const usedCursors = new Set<string>();
    for (let page = 0; page < maxPages; page++) {
      const envelope = await get(path + '?' + parameters.toString());
      if (!envelope) return;
      const { data, meta } = envelope;
      const pagination = paddleObject(paddleObject(meta).pagination);
      if (!Array.isArray(data)) {
        markIncomplete();
        return;
      }
      const { key: idKey, prefix } = collectionIdentity[path];
      for (const value of data.slice(0, pageSize)) {
        const record = paddleObject(value);
        const id = record[idKey];
        if (!paddleEntityId(id, prefix) || seenIds.has(id)) {
          markIncomplete();
          continue;
        }
        seenIds.add(id);
        onRecord(record, id);
      }
      if (data.length > pageSize || typeof pagination.has_more !== 'boolean') {
        markIncomplete();
        return;
      }
      if (!pagination.has_more) return;
      const after = nextCursor(pagination.next, path, paddleObject(data.at(-1))[idKey]);
      if (!after || usedCursors.has(after)) {
        markIncomplete();
        return;
      }
      // Reconstruct the query from our scope. Never take the provider URL as a request target.
      usedCursors.add(after);
      parameters.set('after', after);
    }
    markIncomplete();
  }

  function localIds(ids: string[], prefix: 'txn' | 'sub') {
    const idsForRead = new Set<string>();
    if (ids.length > maxDetails) markIncomplete();
    for (const id of ids.slice(0, maxDetails)) {
      if (paddleEntityId(id, prefix)) idsForRead.add(id);
      else markIncomplete();
    }
    return idsForRead;
  }

  function addCandidate(ids: Set<string>, id: string) {
    if (ids.size >= maxDetails && !ids.has(id)) markIncomplete();
    else ids.add(id);
  }

  const txIds = localIds(local.transactionIds, 'txn');
  const subIds = localIds(local.subscriptionIds, 'sub');
  await list('/transactions', { customer_id: customerId, 'created_at[GTE]': start, 'created_at[LT]': end }, (row, id) => {
    if (row.customer_id !== customerId) markIncomplete();
    else addCandidate(txIds, id);
  });

  const candidates: CandidateEvent[] = [];
  // Paddle retains event history for 90 days. A successful older query is not proof of absence.
  const eventCutoff = readStarted - eventRetentionMs;
  if (startsAt < eventCutoff) markIncomplete();
  if (endsAt > eventCutoff) {
    // The exact customer filter covers its transactions, subscriptions and adjustments.
    // Paddle treats from as exclusive. Keep the exact inclusive edge in the local filter below.
    const exclusiveStart = new Date(startsAt - 1).toISOString();
    await list('/events', { filter: customerId, from: exclusiveStart, to: end }, (event, id) => {
      if (typeof event.event_type !== 'string') return markIncomplete();
      if (!isReconciledPaddleEvent(event.event_type)) return;
      const kind = /^(transaction|subscription|adjustment)\.[a-z_]{1,40}$/.exec(event.event_type)?.[1];
      const data = paddleObject(event.data);
      const occurredAt = event.occurred_at;
      const timestamp = typeof occurredAt === 'string' ? Date.parse(occurredAt) : NaN;
      const prefix = kind === 'transaction' ? 'txn' : kind === 'subscription' ? 'sub' : 'adj';
      if (!paddleEntityId(data.id, prefix) || typeof occurredAt !== 'string' || !Number.isFinite(timestamp)) return markIncomplete();
      if (timestamp < startsAt || timestamp >= endsAt) return;
      if (data.customer_id !== undefined && data.customer_id !== customerId) return markIncomplete();
      const transactionId = prefix === 'txn' ? data.id : paddleEntityId(data.transaction_id, 'txn') ? data.transaction_id : undefined;
      const subscriptionId = prefix === 'sub' ? data.id : paddleEntityId(data.subscription_id, 'sub') ? data.subscription_id : undefined;
      candidates.push({ id, type: event.event_type, occurredAt, entityId: data.id, entityKind: prefix,
        customerId: data.customer_id, transactionId, subscriptionId });
      // Events can reference a transaction created before the requested window and absent locally.
      if (data.customer_id === customerId) {
        if (transactionId) addCandidate(txIds, transactionId);
        if (subscriptionId) addCandidate(subIds, subscriptionId);
      }
    });
  }

  const ownedTransactions = new Set<string>();
  const ownedSubscriptions = new Set<string>();
  const ownedAdjustments = new Set<string>();
  const foreignTransactions = new Set<string>();
  const foreignSubscriptions = new Set<string>();
  for (const id of txIds) {
    const envelope = await get('/transactions/' + id + '?include=adjustments', () => {
      evidence.transactions.push({ id, lookup_status: 'not_found' });
    });
    if (!envelope) continue;
    const transaction = paddleObject(envelope.data);
    if (transaction.id !== id || transaction.customer_id !== customerId) {
      markIncomplete();
      if (transaction.id === id && paddleEntityId(transaction.customer_id, 'ctm')) {
        foreignTransactions.add(id);
        evidence.transactions.push({ id, ownership_mismatch: true });
      }
      continue;
    }
    const adjustments: Entity[] = [];
    function addAdjustment(adjustment: Entity) {
      if (paddleEntityId(adjustment.id, 'adj') && !ownedAdjustments.has(adjustment.id) &&
          adjustment.transaction_id === id && adjustment.customer_id === customerId) {
        adjustments.push(adjustment);
        ownedAdjustments.add(adjustment.id);
      } else markIncomplete();
    }
    if (Array.isArray(transaction.adjustments)) {
      if (transaction.adjustments.length > maxPages * pageSize) markIncomplete();
      for (const value of transaction.adjustments.slice(0, maxPages * pageSize)) addAdjustment(paddleObject(value));
    } else if (transaction.adjustments === undefined) {
      // Paddle omits the include field when none exist. Confirm the empty set with an explicitly scoped list.
      await list('/adjustments', { customer_id: customerId, transaction_id: id }, addAdjustment);
    } else markIncomplete();
    evidence.transactions.push({ ...transaction, adjustments });
    ownedTransactions.add(id);
    const subscriptionId = transaction.subscription_id;
    if (subscriptionId === undefined || subscriptionId === null) continue;
    if (!paddleEntityId(subscriptionId, 'sub')) markIncomplete();
    else addCandidate(subIds, subscriptionId);
  }

  for (const id of subIds) {
    const envelope = await get('/subscriptions/' + id, () => {
      evidence.subscriptions.push({ id, lookup_status: 'not_found' });
    });
    if (!envelope) continue;
    const subscription = paddleObject(envelope.data);
    if (subscription.id !== id || subscription.customer_id !== customerId) {
      markIncomplete();
      if (subscription.id === id && paddleEntityId(subscription.customer_id, 'ctm')) {
        foreignSubscriptions.add(id);
        evidence.subscriptions.push({ id, ownership_mismatch: true });
      }
      continue;
    }
    evidence.subscriptions.push(subscription);
    ownedSubscriptions.add(id);
  }

  for (const event of candidates) {
    const { id, type, occurredAt, entityId, entityKind, transactionId, subscriptionId } = event;
    const knownEntity = entityKind === 'txn' ? ownedTransactions.has(entityId)
      : entityKind === 'sub' ? ownedSubscriptions.has(entityId) : ownedAdjustments.has(entityId);
    const knownRelation = knownEntity || (transactionId !== undefined && ownedTransactions.has(transactionId)) ||
      (subscriptionId !== undefined && ownedSubscriptions.has(subscriptionId));
    if ((event.customerId !== customerId && !knownRelation) ||
        (transactionId !== undefined && foreignTransactions.has(transactionId)) ||
        (subscriptionId !== undefined && foreignSubscriptions.has(subscriptionId))) {
      markIncomplete();
      continue;
    }
    evidence.events.push({
      event_id: id, event_type: type, occurred_at: occurredAt,
      data: { id: entityId, customer_id: customerId, transaction_id: transactionId, subscription_id: subscriptionId },
    });
  }
  return evidence;
}
