import type { DailyRecordsMap } from '../types';
import type { RecordedCoachAction } from './coachActionReview';

export function recordDate(date: string) {
  return new Date(date + 'T12:00:00').toLocaleDateString('es-AR', { day: 'numeric', month: 'short', year: 'numeric' });
}

/** Only fields with a local editable control get hints. Confirmation still uses validActions. */
export function proposalFieldHint(field: string, value: unknown): string | undefined {
  switch (field) {
    case 'name': return String(value ?? '').trim() ? undefined : 'Completá el nombre con los alimentos o bebidas que registraste.';
    case 'activity': return String(value ?? '').trim() ? undefined : 'Completá el nombre de la actividad.';
    case 'time': return /^([01]\d|2[0-3]):[0-5]\d$/.test(String(value)) ? undefined : 'Elegí una hora válida.';
    case 'distance':
    case 'duration':
    case 'calories':
      if (field === 'distance' && value === undefined) return;
      return typeof value === 'number' && Number.isFinite(value) && value > 0 ? undefined : 'Ingresá un valor mayor que cero.';
  }
}

export function receiptEntry(receipt: RecordedCoachAction, records?: DailyRecordsMap) {
  const day = records?.[receipt.dateStr];
  return receipt.type === 'add_meal' ? day?.meals.find(item => item.id === receipt.entryId)
    : day?.workouts.find(item => item.id === receipt.entryId);
}
