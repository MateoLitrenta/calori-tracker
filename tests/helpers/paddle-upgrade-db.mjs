export function acceptedUpgradeTerms(context, funding = 'mixed') {
  const now = Date.now();
  const existingCreditCents = { mixed: 25, cash: 0, credit: 200 }[funding];
  return {
    source: 'paddle_simulated',
    currency: 'USD',
    effectiveAt: new Date(now).toISOString(),
    quoteExpiresAt: new Date(now + 110_000).toISOString(),
    periodStartsAt: context.periodStartsAt,
    periodEndsAt: context.periodEndsAt,
    providerUpdatedAt: context.providerUpdatedAt,
    subscriptionId: context.subscriptionId,
    customerId: context.customerId,
    membershipId: context.membershipId,
    sourcePriceId: context.source.internalPriceId,
    targetPriceId: context.target.internalPriceId,
    sourcePaddlePriceId: context.source.priceId,
    targetPaddlePriceId: context.target.priceId,
    sourceProductId: context.source.productId,
    targetProductId: context.target.productId,
    sourceUnitAmountCents: context.source.amountCents,
    targetUnitAmountCents: context.target.amountCents,
    remainingTimeCreditCents: 150,
    newProratedChargeCents: 350,
    taxCents: Math.round(20 * (200 - existingCreditCents) / 200),
    existingCreditCents,
    dueTodayCents: 200 - existingCreditCents,
    nextChargeCents: context.target.amountCents + 50,
    newSubtotalCents: 315,
    newTaxCents: 35,
    oldSubtotalCents: 135,
    oldTaxCents: 15,
  };
}

export function upgradeSettlementSnapshot(intent, fundingState = 'paid') {
  const { terms, transactionId, receiptAt, intentId, interval } = intent;
  return {
    source: 'transaction', transactionOrigin: 'subscription_update', paymentState: fundingState,
    transactionId, providerUpdatedAt: receiptAt, subscriptionUpdatedAt: receiptAt, upgradeIntentId: intentId,
    subscriptionId: terms.subscriptionId, customerId: terms.customerId,
    productId: terms.targetProductId, priceId: terms.targetPaddlePriceId, currency: terms.currency, interval,
    periodStartsAt: terms.effectiveAt, periodEndsAt: terms.periodEndsAt,
    subscriptionPeriodStartsAt: terms.periodStartsAt, subscriptionPeriodEndsAt: terms.periodEndsAt,
    upgradeSettlement: {
      sourcePriceId: terms.sourcePaddlePriceId, taxCents: terms.taxCents, capturedCents: terms.dueTodayCents,
      remainingTimeCreditCents: terms.remainingTimeCreditCents, newProratedChargeCents: terms.newProratedChargeCents,
      subtotalCents: terms.newSubtotalCents - terms.oldSubtotalCents, grossTaxCents: terms.newTaxCents - terms.oldTaxCents,
      existingCreditCents: terms.existingCreditCents,
    },
  };
}
