import type { CommercialPlanSummary } from '../types/commercial.ts';
import type { CommercialOffer } from './commercialOffers.ts';

declare const __CALORI_REFERENCE_PRICING__: boolean;

export const commercialReferencePricingVisible =
  typeof __CALORI_REFERENCE_PRICING__ !== 'undefined' && __CALORI_REFERENCE_PRICING__;

// Display-only snapshot of the GLOBAL USD laboratory catalog. The server owns user entitlements.
export const commercialReferencePlans: CommercialPlanSummary[] = [
  {
    "plan": "free",
    "limits": {
      "daily": 2,
      "monthly": 30,
      "audioDaily": 0,
      "photoDaily": 1,
      "activeGoals": 0
    },
    "capabilities": {
      "coach": false,
      "goals": false,
      "planning": "none",
      "dictation": false,
      "analysisDays": [],
      "mealEstimate": true,
      "workoutEstimate": false
    }
  },
  {
    "plan": "pro",
    "limits": {
      "daily": 10,
      "monthly": 100,
      "audioDaily": 3,
      "photoDaily": 2,
      "activeGoals": 3
    },
    "capabilities": {
      "coach": true,
      "goals": true,
      "planning": "basic",
      "dictation": true,
      "analysisDays": [
        7
      ],
      "mealEstimate": true,
      "workoutEstimate": true
    }
  },
  {
    "plan": "ultra",
    "limits": {
      "daily": 30,
      "monthly": 200,
      "audioDaily": 10,
      "photoDaily": 6,
      "activeGoals": 8
    },
    "capabilities": {
      "coach": true,
      "goals": true,
      "planning": "advanced",
      "dictation": true,
      "analysisDays": [
        7,
        14,
        30
      ],
      "mealEstimate": true,
      "workoutEstimate": true
    }
  }
];

export const commercialReferencePrices: CommercialOffer[] = [
  { plan: 'free', billingPeriod: 'month', currency: 'USD', market: 'GLOBAL', amountCents: 0 },
  { plan: 'free', billingPeriod: 'year', currency: 'USD', market: 'GLOBAL', amountCents: 0 },
  { plan: 'pro', billingPeriod: 'month', currency: 'USD', market: 'GLOBAL', amountCents: 399 },
  { plan: 'pro', billingPeriod: 'year', currency: 'USD', market: 'GLOBAL', amountCents: 1699 },
  { plan: 'ultra', billingPeriod: 'month', currency: 'USD', market: 'GLOBAL', amountCents: 599 },
  { plan: 'ultra', billingPeriod: 'year', currency: 'USD', market: 'GLOBAL', amountCents: 2299 },
];
