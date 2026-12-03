import { useLayoutEffect } from 'react';
import { landing } from './landing';
import { useLanguage } from './languageContext';
import { applyLandingMetadata } from './landingDocument';

export function useDocumentLanguage() {
  const { language } = useLanguage();
  useLayoutEffect(() => {
    applyLandingMetadata(document, language, landing[language].metadata);
  }, [language]);
  return language;
}
