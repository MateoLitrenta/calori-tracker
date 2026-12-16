import { targetsOn } from './personalTargets.ts';
import { remainingFromTotals } from './remainingCalories.ts';
import { format } from 'date-fns';
import type { ActivityLevel, DailyRecord, DailyRecordsMap, UserProfile } from '../types';
import { createWeightResolver, resolveWeight } from './profileWeight.ts';
export { createWeightResolver, resolveWeight } from './profileWeight.ts';

export const formatDateStr = (date: Date) => format(date, 'yyyy-MM-dd');

const caloriesFormatter = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 20 });
// Presentation only: keep the original number for inputs, storage and calculations.
export const formatCalories = (value: number): string => caloriesFormatter.format(value);

export const generateUUID = () => {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
    const r = Math.random() * 16 | 0, v = c === 'x' ? r : (r & 0x3 | 0x8);
    return v.toString(16);
  });
};

export const calculateBMR = (profile: UserProfile, weight = resolveWeight(profile)): number => {
  const base = 10 * weight + 6.25 * profile.height - 5 * profile.age;
  return Math.round(profile.sex === 'Masculino' ? base + 5 : base - 161);
};

export const getCaloriesIngested = (record: DailyRecord | undefined) => {
  if (!record) return 0;
  return record.meals.reduce((sum, meal) => sum + meal.calories, 0);
};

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

export const getStepCalories = (record: DailyRecord | undefined): number =>
  Math.round((record?.steps ?? 0) * CALORIES_PER_STEP);

// Steps and workouts may overlap. This version uses recorded values without corrections.
export const calculateDailyExpenditure = (profile: UserProfile, record?: DailyRecord,
  weight = resolveWeight(profile, record?.dateStr)): number =>
  Math.round(calculateBMR(profile, weight) + getStepCalories(record) + getWorkoutCalories(record));

function targetForDay(profile: UserProfile, expenditure: number, date: string) {
  const manual = targetsOn(profile.targetHistory,date).calories;
  if (manual !== undefined) return manual;
  let goal: string = profile.goal;
  for (const row of profile.targetHistory ?? []) {
    if (row.day <= date) break;
    if (row.priorGoal) goal = row.priorGoal;
  }
  return Math.round(expenditure + (goal === 'Déficit' ? DEFICIT_ADJUSTMENT
    : goal === 'Superávit' ? SURPLUS_ADJUSTMENT : 0));
}

export const calculateDailyCalorieTarget = (profile: UserProfile, record?: DailyRecord, weight?: number,
  date = record?.dateStr ?? formatDateStr(new Date())): number =>
  targetForDay(profile, calculateDailyExpenditure(profile, record, weight), date);

export const getRemainingCalories = (record: DailyRecord | undefined, dailyTarget: number) =>
  remainingFromTotals(dailyTarget, getCaloriesIngested(record));

export const getRemainingLabel = (remaining: number) =>
  remaining > 0 ? 'Restantes' : remaining < 0 ? 'Exceso' : 'Meta alcanzada';

export const getWorkoutCalories = (record: DailyRecord | undefined) =>
  record?.workouts.reduce((sum, workout) => sum + workout.calories, 0) ?? 0;

export const hasEnergyData = (record: DailyRecord | undefined): record is DailyRecord =>
  !!record && (record.meals.length > 0 || record.workouts.length > 0 || record.steps > 0);

// Historical empty days remain unknown; a daily preview can still show the baseline TMB.
export const getCaloriesBurned = (record: DailyRecord | undefined, profile: UserProfile) =>
  hasEnergyData(record) ? calculateDailyExpenditure(profile, record) : 0;

export const getEstimatedEnergyBalance = (record: DailyRecord | undefined, profile: UserProfile, weight?: number) => {
  if (!record?.meals.length) return null;
  return Math.round(getCaloriesIngested(record) - calculateDailyExpenditure(profile, record, weight));
};

export const getNetBalance = getEstimatedEnergyBalance;

export const buildDailyEnergyContext = (profile: UserProfile, record?: DailyRecord, date = record?.dateStr): string => {
  const weight = resolveWeight(profile, date);
  const consumed = getCaloriesIngested(record);
  const expenditure = calculateDailyExpenditure(profile, record, weight);
  const balance = record?.meals.length ? Math.round(consumed - expenditure) : null;
  return `Nombre: ${profile.name}
Peso actual: ${weight} kg
TMB: ${calculateBMR(profile, weight)} kcal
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
  let target = 0;
  for (const date of new Set(dates)) {
    const record = records[date];
    if (date > today || !record?.meals.length) continue;
    consumed += getCaloriesIngested(record);
    const dailyExpenditure = calculateDailyExpenditure(profile, record, weightAt(date));
    expenditure += dailyExpenditure;
    target += targetForDay(profile, dailyExpenditure, date);
    days++;
  }
  const balance = days ? Math.round(consumed - expenditure) : null;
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
