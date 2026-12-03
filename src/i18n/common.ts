import type { UserGoal } from '../types/index.ts';
import type { Catalog, LanguagePreference } from './language.ts';

interface CommonMessages {
  language: { change: string; options: Record<LanguagePreference, string> };
  theme: { change: string; options: Record<'light' | 'dark' | 'system', string> };
  energyGoal: Record<UserGoal, string>;
}

export const common = {
  es: {
    language: { change: 'Cambiar idioma', options: { auto: 'Automático', es: 'Español', en: 'English' } },
    theme: { change: 'Cambiar Tema', options: { light: 'Claro', dark: 'Oscuro', system: 'Sistema' } },
    energyGoal: { Déficit: 'Déficit', Mantenimiento: 'Mantenimiento', Superávit: 'Superávit' },
  },
  en: {
    language: { change: 'Change language', options: { auto: 'Automatic', es: 'Español', en: 'English' } },
    theme: { change: 'Change theme', options: { light: 'Light', dark: 'Dark', system: 'System' } },
    energyGoal: { Déficit: 'Calorie deficit', Mantenimiento: 'Maintenance', Superávit: 'Calorie surplus' },
  },
} as const satisfies Catalog<CommonMessages>;
