import { targetsOn } from './personalTargets.ts';
export { parseTargets } from './personalTargets.ts';
import { remainingFromTotals } from './remainingCalories.ts';
import { civilDate } from './profileWeight.ts';
import type { ActivityLevel, DailyRecord, DailyRecordsMap, UserProfile } from '../types/index.ts';
import { calculateBMR, isSupportedTarget } from './targetSafety.ts';
export { calculateBMR, canSaveTargets, isSupportedTarget } from './targetSafety.ts';
import { createWeightResolver, profileOn, resolveWeight } from './profileWeight.ts';
export { createWeightResolver, resolveWeight } from './profileWeight.ts';

export const formatDateStr = civilDate;

const caloriesFormatter = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 20 });
// Presentation only: keep the original number for inputs, storage and calculations.
export const formatCalories = (value: number): string => caloriesFormatter.format(value);

export const generateUUID = () => {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
    const r = Math.random() * 16 | 0, v = c === 'x' ? r : (r & 0x3 | 0x8);
    return v.toString(16);
  });
};

// A sum is present only when every logged meal has a valid energy value. Explicit zero is data.
export function completeIntake(record?: DailyRecord): number | null {
  if (!record?.meals.length || record.meals.some(m => !Number.isFinite(m.calories) || m.calories < 0)) return null;
  return record.meals.reduce((sum, meal) => sum + meal.calories, 0);
}

export const getCaloriesIngested = completeIntake;

export const ACTIVITY_MULTIPLIERS: Readonly<Record<ActivityLevel, number>> = {
  Sedentario: 1.20, Moderado: 1.375, Activo: 1.55,
};
export const DEFICIT_ADJUSTMENT = -400;
export const SURPLUS_ADJUSTMENT = 300;

export const normalizeActivityLevel = (value: unknown): ActivityLevel =>
  value === 'Moderado' || value === 'Activo' ? value : 'Sedentario';

export const getActivityMultiplier = (profile: UserProfile): number =>
  ACTIVITY_MULTIPLIERS[normalizeActivityLevel(profile.activity)];

export const calculateTDEE = (profile: UserProfile): number =>
  Math.round(calculateBMR(profile) * getActivityMultiplier(profile));

export const CALORIES_PER_STEP = 0.04;

// A stable ID proves a replay within the same day. Similar names, durations or kcal do not.
export function effectiveWorkouts(record?: DailyRecord) {
  const seen = new Set<string>();
  return (record?.workouts ?? []).filter(workout => {
    if (!workout.id?.trim()) return true;
    if (seen.has(workout.id)) return false;
    seen.add(workout.id);
    return true;
  });
}

function activityTotals(record?: DailyRecord) {
  const raw = record?.steps ?? 0;
  let valid = Number.isSafeInteger(raw) && raw >= 0;
  let included = 0, workouts = 0;
  const sessions = effectiveWorkouts(record);
  for (const workout of sessions) {
    if (!Number.isFinite(workout.calories) || workout.calories < 0) { valid = false; continue; }
    workouts += workout.calories;
    // Only explicit, disjoint counts in this very same counter may be subtracted.
    if (workout.includedSteps !== undefined) {
      if (!Number.isSafeInteger(workout.includedSteps) || workout.includedSteps < 0) valid = false;
      else included += workout.includedSteps;
    }
  }
  if (sessions.length !== record?.workouts.length && record) {
    const byId = new Map(sessions.map(w => [w.id, w]));
    for (const row of record.workouts) {
      const first = byId.get(row.id);
      if (row.id && first && (first.calories !== row.calories || first.includedSteps !== row.includedSteps)) valid = false;
    }
  }
  if (included > raw) valid = false;
  const steps = Math.round((Number.isFinite(raw) && raw > 0 ? raw - (valid ? included : 0) : 0) * CALORIES_PER_STEP);
  return { steps, workouts, valid };
}

export const getStepCalories = (record?: DailyRecord) => activityTotals(record).steps;
export const getWorkoutCalories = (record?: DailyRecord) => activityTotals(record).workouts;

export function dailyEnergy(profile: UserProfile, record?: DailyRecord,
  date = record?.dateStr ?? formatDateStr(new Date()), weight = resolveWeight(profile, date)) {
  const at = profileOn(profile, date);
  const rest = calculateBMR(at, weight);
  const { steps, workouts, valid } = activityTotals(record);
  const expenditure = Math.round(rest + steps + workouts);
  const consumed = completeIntake(record);
  const values = targetsOn(profile.targetHistory, date);
  const adjustment = at.goal === 'Déficit' ? DEFICIT_ADJUSTMENT :
    at.goal === 'Superávit' ? SURPLUS_ADJUSTMENT : at.goal === 'Mantenimiento' ? 0 : null;
  const candidate = values.calories !== undefined ? values.calories :
    valid && adjustment !== null ? expenditure + adjustment : null;
  const known = !profile.targetStatus || profile.targetStatus === 'ready';
  const target = known && candidate !== null && isSupportedTarget(at, weight, candidate, values.weight)
    ? candidate : null;
  const remaining = consumed === null || target === null ? null : remainingFromTotals(target, consumed);
  const balance = valid && consumed !== null && Number.isFinite(expenditure)
    ? Math.round(consumed - expenditure) : null;
  return { rest, steps, workouts, expenditure, consumed, target, remaining, balance, activityValid: valid };
}

export const calculateDailyExpenditure = (profile: UserProfile, record?: DailyRecord, weight?: number) =>
  dailyEnergy(profile, record, record?.dateStr, weight).expenditure;

export const calculateDailyCalorieTarget = (profile: UserProfile, record?: DailyRecord, weight?: number,
  date = record?.dateStr ?? formatDateStr(new Date())) => dailyEnergy(profile, record, date, weight).target;

export function getRemainingCalories(record: DailyRecord | undefined, dailyTarget: number | null) {
  const consumed = completeIntake(record);
  return consumed === null || dailyTarget === null ? null : remainingFromTotals(dailyTarget, consumed);
}

export const getRemainingLabel = (remaining: number) =>
  remaining > 0 ? 'Restantes' : remaining < 0 ? 'Exceso' : 'Meta alcanzada';

export const hasEnergyData = (record: DailyRecord | undefined): record is DailyRecord =>
  !!record && (record.meals.length > 0 || record.workouts.length > 0 || record.steps > 0);

// Historical empty days remain unknown; a daily preview can still show the baseline TMB.
export const getCaloriesBurned = (record: DailyRecord | undefined, profile: UserProfile) =>
  hasEnergyData(record) ? calculateDailyExpenditure(profile, record) : 0;

export const getEstimatedEnergyBalance = (record: DailyRecord | undefined, profile: UserProfile, weight?: number) =>
  dailyEnergy(profile, record, record?.dateStr, weight).balance;

export const getNetBalance = getEstimatedEnergyBalance;

export const buildDailyEnergyContext = (profile: UserProfile, record?: DailyRecord, date = record?.dateStr): string => {
  const weight = resolveWeight(profile, date);
  const { rest, consumed, expenditure, balance } = dailyEnergy(profile, record, date, weight);
  return `Nombre: ${profile.name}
Peso actual: ${weight} kg
TMB: ${rest} kcal
Calorías consumidas hoy (solo comida/bebida): ${balance === null ? 'sin registro' : consumed + ' kcal'}
Gasto estimado hoy: ${expenditure} kcal
Balance energético hoy (consumidas - gasto): ${balance === null ? 'sin datos' : balance + ' kcal'}
Estado: ${balance === null ? 'sin datos' : balance < 0 ? 'Déficit' : balance > 0 ? 'Superávit' : 'Equilibrio'}
Pasos hoy: ${record?.steps ?? 0}
Calorías por pasos: ${getStepCalories(record)} kcal
Calorías por ejercicio registrado: ${getWorkoutCalories(record)} kcal
El gasto de hoy es TMB + calorías de pasos registrados + calorías de ejercicio registradas.
El balance ya está calculado por la app. Un valor negativo es déficit, positivo es superávit y cero es equilibrio.
Usá calorías consumidas, gasto estimado y balance. No hables de metas, objetivos calóricos, calorías restantes ni TDEE, aunque aparezcan en mensajes anteriores.
Pasos y ejercicio pueden solaparse; esta versión usa los valores registrados sin correcciones arbitrarias.`;
};

// Missing, empty and future days are not assumed to have zero intake.
export const aggregateEnergy = (records: DailyRecordsMap, dates: string[], profile: UserProfile,
  today = formatDateStr(new Date()), weightAt = createWeightResolver(profile, records)) => {
  let consumed = 0;
  let days = 0;
  let expenditure = 0;
  let target: number | null = 0;
  for (const date of new Set(dates)) {
    const record = records[date];
    if (date > today || !record?.meals.length) continue;
    const day = dailyEnergy(profile, record, date, weightAt(date));
    if (day.consumed === null || day.balance === null) continue;
    consumed += day.consumed;
    expenditure += day.expenditure;
    target = target === null || day.target === null ? null : target + day.target;
    days++;
  }
  const balance = days ? Math.round(consumed - expenditure) : null;
  // Empty period sums stay zero. A comparable day without a confirmed target
  // invalidates the period target alone, never the recorded intake or balance.
  return { consumed, days, expenditure, target, balance,
    averageBalance: balance === null ? null : Math.round(balance / days) };
};

type BalanceCategory = 'empty' | 'deficit-high' | 'deficit-medium' | 'deficit-low' |
  'neutral' | 'surplus-low' | 'surplus-medium' | 'surplus-high';

export const getBalanceCategory = (balance: number | null): BalanceCategory => {
  if (balance === null) return 'empty';
  if (balance < -500) return 'deficit-high';
  if (balance < -250) return 'deficit-medium';
  if (balance < 0) return 'deficit-low';
  if (balance === 0) return 'neutral';
  if (balance <= 250) return 'surplus-low';
  if (balance <= 500) return 'surplus-medium';
  return 'surplus-high';
};

export const getBalanceTone = (balance: number | null) => {
  const category = getBalanceCategory(balance);
  if (category.startsWith('deficit')) return 'deficit';
  if (category.startsWith('surplus')) return 'surplus';
  return 'neutral';
};

const balanceColors: Record<BalanceCategory, string> = {
  empty: 'bg-slate-200 dark:bg-[#2d333b]',
  'deficit-high': 'bg-heatmap-deficit-high',
  'deficit-medium': 'bg-heatmap-deficit-medium',
  'deficit-low': 'bg-heatmap-deficit-low',
  neutral: 'bg-heatmap-neutral',
  'surplus-low': 'bg-heatmap-surplus-low',
  'surplus-medium': 'bg-heatmap-surplus-medium',
  'surplus-high': 'bg-heatmap-surplus-high',
};

const balanceLabels: Record<BalanceCategory, string> = {
  empty: 'Sin datos',
  'deficit-high': 'Déficit Alto',
  'deficit-medium': 'Déficit Moderado',
  'deficit-low': 'Déficit Leve',
  neutral: 'Mantenimiento',
  'surplus-low': 'Superávit Leve',
  'surplus-medium': 'Superávit Moderado',
  'surplus-high': 'Superávit Alto',
};

const balancePillText: Record<BalanceCategory, string> = {
  empty: 'text-slate-900 dark:text-white',
  'deficit-high': 'text-white',
  'deficit-medium': 'text-black',
  'deficit-low': 'text-black',
  neutral: 'text-white',
  'surplus-low': 'text-black',
  'surplus-medium': 'text-white',
  'surplus-high': 'text-white',
};

export const getHeatmapColor = (balance: number | null) => balanceColors[getBalanceCategory(balance)];
export const getBalanceLabel = (balance: number | null) => balanceLabels[getBalanceCategory(balance)];
export const getBalancePillColor = (balance: number | null) => {
  const category = getBalanceCategory(balance);
  return `${balanceColors[category]} ${balancePillText[category]}`;
};
