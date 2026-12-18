import type { UserProfile } from '../types/index.ts';
import { targetsOn, type Targets } from './personalTargets.ts';
import { resolveWeight } from './profileWeight.ts';

export const calculateBMR = (profile: UserProfile, weight = resolveWeight(profile)): number => {
  const base = 10 * weight + 6.25 * profile.height - 5 * profile.age;
  return Math.round(profile.sex === 'Masculino' ? base + 5 : base - 161);
};

// Scope of unattended estimation, not a clinical threshold, a clamp or a prescribed intake.
// NICE NG246 1.16.8, Mifflin derivation population and DRI 2023 table 5-4. See NUT.2.
function supportedProfile(profile: UserProfile, weight: number, desired?: number) {
  const { age, height, sex } = profile;
  const supportedWeight = (kg: number) => {
    const bmi = kg / ((height / 100) ** 2);
    return Number.isFinite(kg) && kg >= 25 && kg <= 300 && bmi >= 18.5 && bmi < 40;
  };
  return Number.isInteger(age) && age >= 19 && age <= 78 &&
    (sex === 'Femenino' || sex === 'Masculino') && Number.isFinite(height) && height >= 90 && height <= 240 &&
    supportedWeight(weight) && (desired === undefined || supportedWeight(desired));
}

export function isSupportedTarget(profile: UserProfile, weight: number, calories: number, desired?: number) {
  return supportedProfile(profile, weight, desired) && Number.isInteger(calories) &&
    calories > 1200 && calories < 2.5 * calculateBMR(profile, weight);
}

export function canSaveTargets(profile: UserProfile, values: Targets, day: string) {
  if (profile.targetStatus && profile.targetStatus !== 'ready') return false;
  const current = targetsOn(profile.targetHistory, day);
  const weight = resolveWeight(profile, day);
  // Clearing a value and editing unrelated fields must remain possible for legacy records.
  if (values.weight !== undefined && values.weight !== current.weight &&
    !supportedProfile(profile, weight, values.weight)) return false;
  return values.calories === undefined || values.calories === current.calories ||
    isSupportedTarget(profile, weight, values.calories, values.weight);
}
