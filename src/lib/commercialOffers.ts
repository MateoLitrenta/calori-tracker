import { formatNumber, type Language } from '../i18n/language.ts';
import type { CommercialPrice } from '../types/commercial.ts';

export type CommercialOffer = Pick<CommercialPrice, 'plan' | 'billingPeriod' | 'currency' | 'market' | 'amountCents'>;

export function sameCommercialOffer(left: CommercialOffer, right: CommercialOffer) {
  return left.plan === right.plan && left.billingPeriod === right.billingPeriod && left.market === right.market
    && left.currency === right.currency && left.amountCents === right.amountCents;
}

export function formatCommercialAmount(language: Language, cents: number, currency: string) {
  return formatNumber(language, cents / 100, { style: 'currency', currency, currencyDisplay: 'code' });
}

export function annualCommercialTerms(annual: CommercialOffer, offers: readonly CommercialOffer[]) {
  const monthly = offers.find(price => price.plan === annual.plan && price.billingPeriod === 'month'
    && price.currency === annual.currency && price.market === annual.market);
  return {
    monthlyEquivalentCents: Math.round(annual.amountCents / 12),
    savings: monthly?.amountCents ? 1 - annual.amountCents / (monthly.amountCents * 12) : 0,
  };
}
