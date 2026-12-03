import { getBalanceCategory, getBalanceLabel } from '../utils/helpers.ts';
import type { Catalog, Language } from './language.ts';

const englishBalanceLabels = {
  empty: 'No data',
  'deficit-high': 'Large deficit',
  'deficit-medium': 'Moderate deficit',
  'deficit-low': 'Small deficit',
  neutral: 'Maintenance',
  'surplus-low': 'Small surplus',
  'surplus-medium': 'Moderate surplus',
  'surplus-high': 'Large surplus',
} satisfies Record<ReturnType<typeof getBalanceCategory>, string>;

const balanceLabel = {
  es: getBalanceLabel,
  en: value => englishBalanceLabels[getBalanceCategory(value)],
} satisfies Catalog<(value: number | null) => string>;

export function energyBalanceLabel(language: Language, value: number | null) {
  return balanceLabel[language](value);
}
