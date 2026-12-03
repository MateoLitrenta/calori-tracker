export type Language = 'es' | 'en';
export type LanguagePreference = 'auto' | Language;

export interface LanguageSettings {
  language: Language;
  preference: LanguagePreference;
}

export const LANGUAGE_STORAGE_KEY = 'calori-language';
export const languageTags = { es: 'es-AR', en: 'en-US' } as const;

// This function also runs inside index.html before React starts. Keep it self-contained.
export function resolveLanguage(stored: unknown, browserLanguage: unknown): LanguageSettings {
  const saved = typeof stored === 'string' ? stored.trim().toLowerCase() : '';
  const legacyLanguage = /^(es|en)(?:[-_][a-z0-9]{1,8})*$/.exec(saved)?.[1];
  const preference: LanguagePreference = legacyLanguage === 'es' || legacyLanguage === 'en' ? legacyLanguage : 'auto';
  const browser = typeof browserLanguage === 'string' ? browserLanguage.trim() : '';
  const automatic: Language = /^es(?:[-_][a-z0-9]{1,8})*$/i.test(browser) ? 'es' : 'en';
  return { language: preference === 'auto' ? automatic : preference, preference };
}

export function readLanguageSettings(browser = typeof window === 'undefined' ? undefined : window) {
  let saved: string | null | undefined;
  try { saved = browser?.localStorage.getItem(LANGUAGE_STORAGE_KEY); } catch { /* A blocked store leaves automatic detection available. */ }
  return resolveLanguage(saved, browser?.navigator.language);
}

export function isLanguageStorageChange(event: StorageEvent, browser = window) {
  if (event.key !== LANGUAGE_STORAGE_KEY && event.key !== null) return false;
  try { return event.storageArea === browser.localStorage; } catch { return false; }
}

export function languageStartupSource() {
  return `(() => {
    let saved;
    try { saved = window.localStorage.getItem(${JSON.stringify(LANGUAGE_STORAGE_KEY)}); } catch {}
    return (${resolveLanguage.toString()})(saved, window.navigator.language);
  })()`;
}

export type Catalog<Messages> = Readonly<Record<Language, Messages>>;
type Interpolation = Readonly<Record<string, string | number>>;
type PluralForms = Partial<Record<Intl.LDMLPluralRule, string>> & { other: string };

export function interpolate(template: string, values: Interpolation = {}) {
  return template.replace(/\{([\w.-]+)\}/g, (_, key: string) => {
    if (!Object.hasOwn(values, key)) throw new Error(`Missing translation value: ${key}`);
    return String(values[key]);
  });
}

export function translate<Messages extends Record<string, string>>(
  catalog: Catalog<Messages>, language: Language, key: keyof Messages, values?: Interpolation,
) {
  const messages = catalog[language];
  if (!messages || !Object.hasOwn(messages, key) || typeof messages[key] !== 'string') {
    throw new Error(`Missing translation: ${language}.${String(key)}`);
  }
  return interpolate(messages[key], values);
}

export function formatNumber(language: Language, value: number, options?: Intl.NumberFormatOptions) {
  return new Intl.NumberFormat(languageTags[language], options).format(value);
}

/** Editable quantities never include grouping. Keep the draft untouched until validation or save. */
export function parseDecimalInput(text: string): number {
  const draft = text.trim();
  return /^[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(draft) ? Number(draft.replace(',', '.')) : NaN;
}

export function formatDecimalInput(language: Language, value: number): string {
  return formatNumber(language, value, { useGrouping: false, maximumFractionDigits: 20 });
}

export function formatDate(language: Language, value: Date | number, options?: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat(languageTags[language], options).format(value);
}

export function translatePlural(language: Language, count: number, forms: PluralForms, values?: Interpolation) {
  const rule = new Intl.PluralRules(languageTags[language]).select(count);
  return interpolate(forms[rule] ?? forms.other, { ...values, count: formatNumber(language, count) });
}
