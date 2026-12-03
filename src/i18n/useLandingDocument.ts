import { useLayoutEffect } from 'react';
import { landing } from './landing';
import { useLanguage } from './languageContext';
import { applyLandingMetadata } from './landingDocument';

export function useLandingDocument(isLanding: boolean | undefined) {
  const { language } = useLanguage();
  useLayoutEffect(() => {
    // While auth resolves, keep the language selected by the inline startup.
    if (isLanding === undefined) return;
    const visibleLanguage = isLanding ? language : 'es';
    applyLandingMetadata(document, visibleLanguage, landing[visibleLanguage].metadata);
  }, [isLanding, language]);
}
