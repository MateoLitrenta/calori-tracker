import { landing } from '../src/i18n/landing.ts';
import { applyLandingMetadata } from '../src/i18n/landingDocument.ts';
import { languageStartupSource } from '../src/i18n/language.ts';

// Spanish is the static social/crawler fallback for the single canonical URL.
// The head script applies the visitor's language before the public template appears.
export function localizeLandingHtml(html: string) {
  const fallback = landing.es.metadata;
  const escape = (value: string) => value.replaceAll('&', '&amp;').replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  const script = [
    `const settings = ${languageStartupSource()};`,
    'initialLandingLanguage = settings.language;',
    `if (initialLandingLanguage === 'en') (${applyLandingMetadata.toString()})(document, 'en',`,
    `  ${JSON.stringify(landing.en.metadata).replaceAll('<', '\\u003c')});`,
  ].join('\n');
  return html.replace(/\{\{landing\.(title|description|locale|imageAlt)\}\}/g,
    (_, field: keyof typeof fallback) => escape(fallback[field]))
    .replace('/* resolve-landing-language */', () => script);
}
