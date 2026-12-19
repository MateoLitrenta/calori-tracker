export function civilDate(date: Date) {
  if (!Number.isFinite(date.getTime())) throw new RangeError('Invalid time value');
  return [String(date.getFullYear()).padStart(4,'0'), String(date.getMonth()+1).padStart(2,'0'),
    String(date.getDate()).padStart(2,'0')].join('-');
}
import type { DailyRecordsMap, UserProfile } from '../types/index.ts';

type WeightMeasurement = { dateStr: string; weight: number };
type WeightProfile = Pick<UserProfile, 'weight' | 'records' | 'targetHistory'>;

// Revisions are newest first. Rewind only changes AFTER the civil day,
// including multiple edits on the same day. Legacy rows can rewind mode
// only. Never interpolate ages or turn profile edits into weigh-ins.
export function profileOn(profile: UserProfile, date: string): UserProfile {
  let result = profile;
  for (const row of profile.targetHistory ?? []) {
    if (row.day <= date) break;
    if (row.priorProfile) {
      const { age, sex, height, weight, goal } = row.priorProfile;
      result = { ...result, age, sex, height, weight, goal };
    } else if (row.priorGoal === 'Mantenimiento' || row.priorGoal === 'Superávit' || row.priorGoal === 'Déficit') {
      result = { ...result, goal: row.priorGoal };
    }
  }
  return result;
}

const localToday = () => civilDate(new Date());

function createMeasurementLookup(records?: DailyRecordsMap) {
  const measurements: WeightMeasurement[] = [];
  for (const record of Object.values(records ?? {})) {
    const weight = record?.weight;
    if (typeof weight !== 'number' || !Number.isFinite(weight) || weight <= 0) continue;
    const { dateStr } = record;
    if (typeof dateStr !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr) ||
      dateStr < '0001-01-01' || !Number.isFinite(Date.parse(dateStr)) ||
      new Date(dateStr).toISOString().slice(0,10) !== dateStr) continue;
    measurements.push({ dateStr, weight });
  }
  measurements.sort((a, b) => b.dateStr.localeCompare(a.dateStr));
  return (date: string) => measurements.find(measurement => measurement.dateStr <= date);
}

export function latestWeightMeasurement(records: DailyRecordsMap, date = localToday()) {
  return createMeasurementLookup(records)(date);
}

export function createWeightResolver(profile: WeightProfile, records = profile.records) {
  const measurementAt = createMeasurementLookup(records);
  const revisions = profile.targetHistory?.filter(row => row.priorProfile).reverse();
  return (date: string) => {
    const measurement = measurementAt(date);
    if (measurement) return measurement.weight;
    const revision = revisions?.find(row => row.day > date);
    return revision?.priorProfile ? revision.priorProfile.weight : profile.weight;
  };
}

export function resolveWeight(profile: WeightProfile, date = localToday()) {
  return createWeightResolver(profile)(date);
}
