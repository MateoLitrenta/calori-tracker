import { CaretDown, Heart } from '@phosphor-icons/react';
import { registrationCopy } from '../i18n/registration.ts';
import type { Language } from '../i18n/language.ts';
import { choices } from '../lib/onbDraft.ts';
import type { RegistrationPreferences } from '../lib/onboardingHandoff.ts';

export default function RegistrationSummary({ language, preferences }: {
  language: Language; preferences?: RegistrationPreferences;
}) {
  const { t, labels } = registrationCopy(language === 'en');
  const describe = (key: keyof typeof labels, values: string[]) => values
    .map(value => labels[key][choices[key].indexOf(value)]).filter(Boolean).join(', ');
  const rows = preferences ? [
    [t('Objetivo inicial', 'Starting goal'), describe('goal', [preferences.goal])],
    [t('Peso objetivo inicial', 'Initial goal weight'), preferences.target ? preferences.target.toLocaleString(language) + ' kg' : ''],
    [t('Actividad cotidiana', 'Daily activity'), describe('activity', [preferences.activity])],
    [t('Dificultades', 'Challenges'), describe('barriers', preferences.barriers)],
    [t('Alimentación', 'Diet'), describe('diet', [preferences.diet])],
    [t('Preferencias', 'Preferences'), describe('extras', preferences.extras)],
    [t('Entrenamientos por semana', 'Training days per week'), describe('frequency', [preferences.frequency])],
    [t('Deportes', 'Sports'), describe('sports', preferences.sports)],
    [t('Ritmo', 'Pace'), describe('pace', [preferences.pace])],
    [t('Apoyo del Coach', 'Coach support'), describe('coach', preferences.coach)],
    [t('Recordatorios', 'Reminders'), preferences.reminders
      ? t('Me interesan cuando estén disponibles', 'Interested when available') : t('Desactivados', 'Off')],
  ] : [];
  return <details className="profile-panel profile-disclosure">
    <summary className="profile-section-title min-h-11 cursor-pointer">
      <Heart size={20} aria-hidden="true" />{t('Mis preferencias', 'My preferences')}<CaretDown aria-hidden="true" size={18} />
    </summary>
    <p className="profile-muted">{preferences ? t('Tus respuestas al registrarte.', 'Your answers at sign-up.')
      : t('No hay preferencias iniciales disponibles.', 'No sign-up preferences available.')}</p>
    {preferences && <dl className="grid gap-3 py-2">
      {rows.map(([label, value]) => value && <div key={label}>
        <dt className="profile-muted text-sm">{label}</dt>
        <dd>{value}</dd>
      </div>)}
    </dl>}
  </details>;
}
