import type { DailyRecordsMap } from '../types';
import type { RecordedCoachAction } from './coachActionReview';
import { coach } from '../i18n/coach.ts';
import { formatHomeTime } from '../i18n/home.ts';
import { formatDate, type Language } from '../i18n/language.ts';

export function recordDate(date: string, language: Language = 'es') {
  return formatDate(language, new Date(date + 'T12:00:00'), { day: 'numeric', month: 'short', year: 'numeric' });
}

export function recordTime(time: string, language: Language = 'es') { return formatHomeTime(language, time); }

/** Only fields with a local editable control get hints. Confirmation still uses validActions. */
export function proposalFieldHint(field: string, value: unknown, language: Language = 'es'): string | undefined {
  const hints = coach[language].proposal.hints;
  switch (field) {
    case 'name': return String(value ?? '').trim() ? undefined : hints.name;
    case 'activity': return String(value ?? '').trim() ? undefined : hints.activity;
    case 'time': return /^([01]\d|2[0-3]):[0-5]\d$/.test(String(value)) ? undefined : hints.time;
    case 'distance':
    case 'duration':
    case 'calories':
      if (field === 'distance' && value === undefined) return;
      return typeof value === 'number' && Number.isFinite(value) && value > 0 ? undefined : hints.number;
  }
}

export function receiptEntry(receipt: RecordedCoachAction, records?: DailyRecordsMap) {
  const day = records?.[receipt.dateStr];
  return receipt.type === 'add_meal' ? day?.meals.find(item => item.id === receipt.entryId)
    : day?.workouts.find(item => item.id === receipt.entryId);
}
