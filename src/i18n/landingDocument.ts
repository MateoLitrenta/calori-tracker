import type { landing } from './landing.ts';
import type { Language } from './language.ts';

type Metadata = (typeof landing)[Language]['metadata'];

// Also embedded in the blocking head script by Vite. Keep this function self-contained.
export function applyLandingMetadata(doc: Document, language: Language, copy: Metadata) {
  doc.documentElement.lang = language === 'es' ? 'es-AR' : 'en';
  doc.title = copy.title;
  const set = (selector: string, value: string) => {
    doc.querySelectorAll(selector).forEach(meta => meta.setAttribute('content', value));
  };
  set('meta[property="og:locale"]', copy.locale);
  set('meta[property="og:title"], meta[name="twitter:title"]', copy.title);
  set('meta[name="description"], meta[property="og:description"], meta[name="twitter:description"]', copy.description);
  set('meta[property="og:image:alt"], meta[name="twitter:image:alt"]', copy.imageAlt);
}
