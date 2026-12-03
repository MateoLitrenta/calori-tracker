import { createContext, useContext } from 'react';
import type { LanguagePreference, LanguageSettings } from './language.ts';

interface LanguageState extends LanguageSettings {
  setPreference: (preference: LanguagePreference) => void;
}

export const LanguageContext = createContext<LanguageState | null>(null);

export function useLanguage(): LanguageState {
  const state = useContext(LanguageContext);
  if (!state) throw new Error('useLanguage must be used within LanguageProvider');
  return state;
}
