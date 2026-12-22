import type { MealMacros } from '../lib/mealMacros.ts';

export type MealType = 'Desayuno' | 'Almuerzo' | 'Merienda' | 'Cena' | 'Snack';
export type UserSex = 'Masculino' | 'Femenino';
export type UserGoal = 'Déficit' | 'Mantenimiento' | 'Superávit';
export type ActivityLevel = 'Sedentario' | 'Moderado' | 'Activo';

export interface MealEntry extends MealMacros {
  id: string;
  name: string;
  type: MealType;
  calories: number;
  time?: string; // Format: HH:mm
  details?: string;
  photo_path?: string | null;
}

export interface WorkoutMeta {
  intensity: 'low' | 'moderate' | 'high' | null;
  source: 'manual' | 'external' | 'estimated' | null;
  category: 'Gimnasio' | 'Fútbol' | 'Correr' | 'Natación' | 'Caminata' | null;
}

export interface WorkoutEntry {
  workoutMeta?: WorkoutMeta;
  /** Confirmed subset of this day's step counter. Never inferred from activity or duration. */
  includedSteps?: number;
  id: string;
  activity: string;
  duration: number;
  calories: number;
  muscles: string[]; // optional tags
  details?: string; // routine details
  time?: string; // Format: HH:mm
  distance?: number; // km
  pace?: string; // min/km
}

export interface DailyRecord {
  /** Opaque server concurrency tokens; never derived from timestamps or UI data. */
  version?: string | null;
  generation?: string;
  dateStr: string; // Format: YYYY-MM-DD
  date: Date;
  meals: MealEntry[];
  workouts: WorkoutEntry[];
  steps: number;
  water: number; // ml
  weight?: number; // kg
}

export type DailyRecordsMap = Record<string, DailyRecord>;

export interface UserProfile {
  targetStatus?: 'loading' | 'ready' | 'error';
  estimatedMacrosWritable?: boolean;
  targetHistory?: import('../utils/personalTargets.ts').Revision[];
  recordGeneration?: string;
  recordProtocol?: 'unavailable' | 'prepared' | 'atomic' | 'read_only';
  mealMacrosWritable?: boolean;
  id: string;
  user_id?: string;
  avatar_path?: string | null;
  onboarding_completed?: boolean;
  name: string;
  age: number;
  sex: UserSex;
  height: number;
  weight: number;
  goal: UserGoal;
  activity?: ActivityLevel;
  records: DailyRecordsMap;
  created_at?: string;
}
