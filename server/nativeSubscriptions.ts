// Internal 7D.2 contract only. A provider notification is a lookup hint.
// No public endpoint, receipt transport, SDK or entitlement resolver here.
export type NativeAction = 'purchase' | 'renew' | 'recover' | 'change' | 'cancel' |
  'expire' | 'grace' | 'billing_issue' | 'refund' | 'revoke' | 'restore';

interface Scope {
  application: string;
  environment: 'sandbox' | 'production';
  store: 'apple' | 'google';
  product: string;
  appUserId: string;
}

export interface NativeNotice extends Scope {
  eventId: string;
  originalAppUserId: string;
  aliases: string[];
  transfer: boolean;
  transactionRef: string;
}

export type CanonicalPeriod = Scope & {
  kind: NativeAction;
  startsAt: string;
  endsAt: string;
  graceUntil?: string;
  versionAt: string;
  amountMicros: number;
  currency: string;
  offer: string;
} & (
  | { store: 'apple'; originalTransactionId: string; transactionId: string }
  | { store: 'google'; basePlan: string; orderId: string; rootTokenHash: string;
      tokenHash: string; linkedHash?: string }
);

interface VerifiedOwner {
  userId: string;
  appUserId: string;
}

// The server supplies the authenticated 017 identity and an independent
// canonical reader. Never deserialize these dependencies from a request.
export async function reconcileNativeFixture(owner: VerifiedOwner, expectedApp: string, notice: NativeNotice,
  readCanonical: () => Promise<CanonicalPeriod>, apply: (ownerId: string, fact: Record<string, unknown>) => Promise<string>) {
  if (!owner.userId || !owner.appUserId || !expectedApp || notice.application !== expectedApp ||
    notice.environment !== 'sandbox' || notice.appUserId !== owner.appUserId ||
    notice.originalAppUserId !== owner.appUserId || notice.transfer !== false ||
    !Array.isArray(notice.aliases) || notice.aliases.some(id => id !== owner.appUserId)) return 'review';
  const period = await readCanonical();
  if (period.environment !== 'sandbox' || period.store !== notice.store || period.application !== expectedApp ||
    period.product !== notice.product || period.appUserId !== owner.appUserId ||
    !Number.isSafeInteger(period.amountMicros) || period.amountMicros < 0) return 'review';
  const reference = period.store === 'apple'
    ? { chainRef: period.originalTransactionId, transactionRef: period.transactionId, basePlan: '' }
    : { chainRef: period.rootTokenHash, transactionRef: period.orderId, basePlan: period.basePlan,
      tokenHash: period.tokenHash, linkedHash: period.linkedHash };
  if (reference.transactionRef !== notice.transactionRef) return 'review';
  return apply(owner.userId, {
    ...reference, eventId: notice.eventId, store: period.store, application: expectedApp,
    appUserId: owner.appUserId, environment: 'sandbox', product: period.product, offer: period.offer,
    kind: period.kind, versionAt: period.versionAt, startsAt: period.startsAt, endsAt: period.endsAt,
    graceUntil: period.graceUntil, currency: period.currency, amountMicros: period.amountMicros,
  });
}
