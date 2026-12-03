import { useEffect, useState, type ReactNode } from 'react';
import { LanguageContext } from './languageContext.ts';
import { LANGUAGE_STORAGE_KEY, readLanguageSettings, resolveLanguage, type Language, type LanguagePreference } from './language.ts';

export function LanguageProvider({ children, initialLanguage }: { children: ReactNode; initialLanguage?: Language }) {
  const [settings, setSettings] = useState(() => initialLanguage
    ? { language: initialLanguage, preference: 'auto' as const }
    : readLanguageSettings());

  useEffect(() => {
    const followBrowser = () => setSettings(current => {
      if (current.preference !== 'auto') return current;
      const next = resolveLanguage('auto', window.navigator.language);
      return next.language === current.language ? current : next;
    });
    window.addEventListener('languagechange', followBrowser);
    return () => window.removeEventListener('languagechange', followBrowser);
  }, []);

  const setPreference = (preference: LanguagePreference) => {
    try { window.localStorage.setItem(LANGUAGE_STORAGE_KEY, preference); } catch { /* Keep the preference for the current page session. */ }
    setSettings(resolveLanguage(preference, window.navigator.language));
  };

  return <LanguageContext.Provider value={{ ...settings, setPreference }}>{children}</LanguageContext.Provider>;
}
