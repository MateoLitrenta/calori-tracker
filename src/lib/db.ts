import type { PreferenceCommand } from './personalPreferences.ts';
import { supabase } from './supabase';

export async function deleteUserRecords(): Promise<void> {
  const { data, error } = await supabase.rpc('delete_my_daily_records');
  if (error) throw error;
  if (data !== true) throw new Error('El backend no confirmó el borrado');
}
import type { UserProfile, DailyRecord, MealEntry, WorkoutEntry } from '../types';
import { generateUUID, normalizeActivityLevel, parseTargets } from '../utils/helpers';
import { MEAL_MACRO_KEYS, normalizeMacroGrams, readEstimatedMacros } from './mealMacros.ts';

// PostgREST can return no error for an UPDATE/DELETE hidden by RLS or a
// concurrently removed row. Require one returned identity before confirming.
function confirmWrite(data: { id: string } | null, error: unknown): void {
  if (error) throw error;
  if (!data?.id) throw new Error('No pudimos confirmar el guardado. Revisá la conexión e intentá de nuevo.');
}

export const fetchUserData = async (userId: string, userEmail?: string): Promise<UserProfile | null> => {
  try {
    let { data: profile, error: pErr } = await supabase
      .from('profiles')
      .select('*')
      .or(`id.eq.${userId},user_id.eq.${userId}`)
      .maybeSingle();

    if (pErr) throw pErr;

    if (!profile) {
      const defaultName = userEmail ? userEmail.split('@')[0] : 'Usuario';
      const { data: newProfile, error: insertErr } = await supabase
        .from('profiles')
        .upsert({
          id: userId,
          user_id: userId,
          name: defaultName,
          age: 25,
          weight_kg: 70,
          height_cm: 170,
          gender: 'Masculino',
          goal: 'Mantenimiento',
          activity_level: 'Sedentario',
          onboarding_completed: false
        }, { onConflict: 'id', ignoreDuplicates: true })
        .select()
        .maybeSingle();
        
      if (insertErr) throw insertErr;
      profile = newProfile;
      // Another tab may have initialized this profile after our first read.
      // DO NOTHING preserves its settings; read the winning row instead.
      if (!profile) {
        const { data, error } = await supabase.from('profiles').select('*')
          .or(`id.eq.${userId},user_id.eq.${userId}`).single();
        if (error) throw error;
        profile = data;
      }
      if (!profile) throw new Error('No pudimos confirmar el perfil');
    }

    const snapshot = await fetchRecordSnapshot(userId, true);
    const recordsMap = snapshot.records;
    // Legacy profiles may carry a false migration default despite prior use.
    // Keep the old short form for untouched placeholders only.
    const established = Object.keys(recordsMap).length > 0 || Boolean(profile.avatar_path) ||
      (profile.age != null && profile.age !== 25) || (profile.height_cm != null && profile.height_cm !== 170) ||
      (profile.weight_kg != null && profile.weight_kg !== 70) || profile.gender === 'Femenino' ||
      (profile.goal != null && profile.goal !== 'Mantenimiento') ||
      Boolean(userEmail && profile.name && profile.name !== userEmail.split('@')[0]);

    return {
      id: profile.id,
      user_id: userId,
      avatar_path: profile.avatar_path ?? null,
      onboarding_completed: profile.onboarding_completed !== false || established,
      name: profile.name,
      age: profile.age,
      sex: profile.gender as any,
      height: profile.height_cm,
      weight: profile.weight_kg,
      goal: profile.goal as any,
      activity: normalizeActivityLevel(profile.activity_level),
      records: recordsMap,
      recordGeneration: snapshot.generation ?? undefined,
      recordProtocol: snapshot.protocol,
      mealMacrosWritable: snapshot.mealMacrosWritable,
      estimatedMacrosWritable: snapshot.estimatedMacrosWritable,
      targetStatus: 'loading',
    };
  } catch (e) {
    console.error('Supabase fetch error:', e);
    return null;
  }
};

function mapMeal(row: any): MealEntry {
  return {
    id: row.id, name: row.description, type: row.meal_type, calories: row.calories,
    time: row.time_str, details: row.meal_details, photo_path: row.photo_path,
    proteinG: row.protein_g, carbsG: row.carbs_g, fatG: row.fat_g,
    ...readEstimatedMacros(row.estimated_macros),
  };
}

function validMacroGrams(value: number | null): number | null {
  // JSON would otherwise turn a non-finite number into an explicit null.
  if (value !== null && normalizeMacroGrams(value) !== value) {
    throw new RecordPersistenceError('invalid', 'No se pudo guardar el registro completo. Revisá los datos; tu borrador se conserva.');
  }
  return value;
}

function mealMacroColumns(meal: MealEntry) {
  // Omission preserves stored values for older clients. Explicit null clears them.
  return {
    ...(meal.proteinG === undefined ? {} : { protein_g: validMacroGrams(meal.proteinG) }),
    ...(meal.carbsG === undefined ? {} : { carbs_g: validMacroGrams(meal.carbsG) }),
    ...(meal.fatG === undefined ? {} : { fat_g: validMacroGrams(meal.fatG) }),
  };
}

export const fetchDailyLog = async (userId: string, dateStr: string): Promise<DailyRecord | null> => {
  try {
    const { data: l, error } = await supabase
      .from('daily_logs')
      .select('*, meals(*), workouts(*)')
      .eq('user_id', userId)
      .eq('date', dateStr)
      .maybeSingle();

    if (error) throw error;
    if (!l) return null;

    return {
      dateStr: l.date,
      date: new Date(l.date),
      steps: l.steps,
      water: l.water_ml,
      weight: l.weight,
      meals: (l.meals || []).map(mapMeal),
      workouts: (l.workouts || []).map((e: any) => ({
        id: e.id, activity: e.activity_name, duration: e.duration_min, calories: e.calories_burned, muscles: [], details: e.workout_details, time: e.time_str, distance: e.distance_km, pace: e.pace_str, ...(e.workout_meta && { workoutMeta: e.workout_meta })
      }))
    };
  } catch (e) {
    console.error('Fetch daily log error:', e);
    return null;
  }
};

const measurements = ({ age, sex, height, weight, goal }: UserProfile) => ({ age, sex, height, weight, goal });

export const syncProfile = async (p: UserProfile, previous?: UserProfile) => {
  if (previous) {
    if (previous.id !== p.id || !p.user_id || previous.user_id !== p.user_id) throw Error('Profile changed');
    const before = measurements(previous), next = measurements(p);
    if (JSON.stringify(before) === JSON.stringify(next)) {
      // A name or activity edit must not write an older copy of the measurements.
      const { data, error } = await supabase.from('profiles').update({
        name: p.name, activity_level: normalizeActivityLevel(p.activity),
      }).or(`id.eq.${p.id},user_id.eq.${p.id}`).select('id').single();
      confirmWrite(data, error);
      return;
    }
    const response = await ownedRpc(p.user_id, 'calori_update_profile_v1', {
      p_expected: before,
      p_profile: { ...next, name: p.name, activity: normalizeActivityLevel(p.activity) },
      p_zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    });
    if (!response.error) {
      const rows = verifiedRevisions(response.data);
      if (!rows[0]?.priorProfile) throw Error('Profile revision unavailable');
      return rows;
    }
    // A server without context capture cannot preserve an existing history.
    if (response.error.code !== 'PGRST202' || Object.keys(previous.records).length ||
        previous.targetHistory?.length || previous.targetStatus !== 'ready') throw response.error;
  }
  const { data, error } = await supabase.from('profiles').update({
    name: p.name, 
    age: p.age, 
    gender: p.sex, 
    height_cm: p.height, 
    weight_kg: p.weight, 
    goal: p.goal,
    activity_level: normalizeActivityLevel(p.activity)
  }).or(`id.eq.${p.id},user_id.eq.${p.id}`).select('id').single();
  confirmWrite(data, error);
};

export const syncAvatarPath = async (userId: string, avatarPath: string | null) => {
  const { data, error } = await supabase.from('profiles')
    .update({ avatar_path: avatarPath })
    .or(`id.eq.${userId},user_id.eq.${userId}`)
    .select('id')
    .single();
  if (error || !data) throw error ?? new Error('No se pudo actualizar la foto del perfil');
};

export const completeOnboarding = async (userId: string, details: Pick<UserProfile, 'name' | 'age' | 'sex' | 'height' | 'weight'>) => {
  if (!details.name.trim() || !Number.isInteger(details.age) || details.age < 18 || details.age > 120 ||
      !['Masculino', 'Femenino'].includes(details.sex) ||
      !Number.isFinite(details.height) || details.height <= 0 || !Number.isFinite(details.weight) || details.weight <= 0) {
    throw new Error('Revisá tus datos personales antes de continuar.');
  }
  const { data, error } = await supabase.from('profiles').update({
    name: details.name.trim(), age: details.age, gender: details.sex,
    height_cm: details.height, weight_kg: details.weight, onboarding_completed: true,
  }).or(`id.eq.${userId},user_id.eq.${userId}`).select('id,onboarding_completed').single();
  if (error) throw error;
  if (data?.onboarding_completed !== true) throw new Error('No pudimos confirmar el guardado. Intentá de nuevo.');
};

export const ensureDailyLog = async (userId: string, record: DailyRecord) => {
  try {
    let { data: log, error: searchErr } = await supabase.from('daily_logs')
      .select('id').eq('user_id', userId).eq('date', record.dateStr).maybeSingle();
    
    if (searchErr) throw searchErr;

    if (!log) {
      const newId = generateUUID();
      const { data, error: insertErr } = await supabase.from('daily_logs').insert({
        id: newId,
        user_id: userId,
        profile_id: userId, 
        date: record.dateStr, 
        steps: record.steps, 
        water_ml: record.water,
        weight: record.weight
      }).select('id').single();
      confirmWrite(data, insertErr);
      return newId;
    } else {
      const { data, error: updateErr } = await supabase.from('daily_logs').update({
        steps: record.steps, water_ml: record.water, weight: record.weight
      }).eq('id', log.id).select('id').single();
      confirmWrite(data, updateErr);
      return log.id;
    }
  } catch (e) {
    console.error('Error ensuring daily log:', e);
    return null;
  }
};

export const syncAddMeal = async (userId: string, logId: string, meal: MealEntry, dateStr: string) => {
  assertNoMealMacroChanges([meal], []);
  const { data, error } = await supabase.from('meals').insert({
    id: meal.id, 
    user_id: userId,
    daily_log_id: logId, 
    date: dateStr,
    description: meal.name, 
    meal_type: meal.type, 
    calories: meal.calories,
    time_str: meal.time || null,
    meal_details: meal.details || null,
    photo_path: meal.photo_path ?? null,
  }).select('id').single();
  confirmWrite(data, error);
};

export const syncDeleteMeal = async (mealId: string) => {
  const { data, error } = await supabase.from('meals').delete().eq('id', mealId).select('id').single();
  confirmWrite(data, error);
};

export const syncAddWorkout = async (userId: string, logId: string, w: WorkoutEntry, dateStr: string) => {
  const { data, error } = await supabase.from('workouts').insert({
    id: w.id, 
    user_id: userId,
    daily_log_id: logId, 
    date: dateStr,
    activity_name: w.activity, 
    duration_min: w.duration, 
    calories_burned: w.calories,
    workout_details: w.details || null,
    time_str: w.time || null,
    distance_km: w.distance || null,
    pace_str: w.pace || null,
    ...(w.workoutMeta && { workout_meta: w.workoutMeta })
  }).select('id').single();
  confirmWrite(data, error);
};

export const syncDeleteWorkout = async (wId: string) => {
  const { data, error } = await supabase.from('workouts').delete().eq('id', wId).select('id').single();
  confirmWrite(data, error);
};

export const syncUpdateMeal = async (meal: MealEntry) => {
  assertNoMealMacroChanges([meal], []);
  const { data, error } = await supabase.from('meals').update({
    description: meal.name, 
    meal_type: meal.type, 
    calories: meal.calories,
    time_str: meal.time || null,
    meal_details: meal.details || null,
    photo_path: meal.photo_path ?? null,
  }).eq('id', meal.id).select('id').single();
  confirmWrite(data, error);
};

export const syncUpdateWorkout = async (w: WorkoutEntry) => {
  const { data, error } = await supabase.from('workouts').update({
    activity_name: w.activity, 
    duration_min: w.duration, 
    calories_burned: w.calories,
    workout_details: w.details || null,
    time_str: w.time || null,
    distance_km: w.distance || null,
    pace_str: w.pace || null,
    ...(w.workoutMeta && { workout_meta: w.workoutMeta })
  }).eq('id', w.id).select('id').single();
  confirmWrite(data, error);
};

export type RecordProtocol = 'unavailable' | 'prepared' | 'atomic' | 'read_only';
export interface RecordSnapshot {
  protocol: RecordProtocol;
  mealMacrosWritable: boolean;
  estimatedMacrosWritable?: boolean;
  generation: string | null;
  records: Record<string, DailyRecord>;
}
export type RecordFailureKind = 'conflict' | 'ambiguous' | 'session' | 'inactive' | 'invalid';
export class RecordPersistenceError extends Error {
  kind: RecordFailureKind;
  constructor(kind: RecordFailureKind, message: string) { super(message); this.name = 'RecordPersistenceError'; this.kind = kind; }
}
export interface RecordReceipt { operation_id: string; generation: string; day_id?: string; version?: string; deleted_days?: number }
export interface RecordIntent {
  mayHaveCommitted?: boolean;
  proposalId?: string;
  // After asking for a fence the only safe next steps are a read or that same fence.
  discardRequested?: boolean;
  operationId: string;
  kind: 'save' | 'reset';
  generation: string;
  date?: string;
  expectedVersion?: string | null;
  payload?: ReturnType<typeof recordPayload>;
  fingerprint: string;
}
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const versionPattern = /^[1-9][0-9]*$/;
const unavailableMessage = 'El guardado seguro todavía no está habilitado. Tus datos siguen en el formulario.';
export const mealMacrosUnavailableMessage = 'El guardado de macronutrientes todavía no está disponible. Tu borrador se conserva.';

function assertNoMealMacroChanges(meals: readonly MealEntry[], previousMeals: readonly MealEntry[]) {
  const previous = new Map(previousMeals.map(meal => [meal.id, meal]));
  for (const meal of meals) {
    const stored = previous.get(meal.id);
    if (MEAL_MACRO_KEYS.some(key => meal[key] !== undefined && meal[key] !== (stored?.[key] ?? null)))
      throw new RecordPersistenceError('inactive', mealMacrosUnavailableMessage);
  }
}

/** Array order is not an entry identity. Canonical ordering keeps explicit retries identical. */
export function recordPayload(record: DailyRecord, includeMealMacros = true, includeEstimates = false) {
  return {
    steps: record.steps, water_ml: record.water, weight: record.weight ?? null,
    meals: record.meals.map(m => ({ id: m.id, description: m.name, meal_type: m.type,
      calories: m.calories, time_str: m.time ?? null, meal_details: m.details ?? null,
      photo_path: m.photo_path ?? null, ...(includeMealMacros ? mealMacroColumns(m) : {}),
      ...(includeMealMacros && includeEstimates && m.estimatedMacros !== undefined
        ? { estimated_macros: m.estimatedMacros } : {}) })).sort((a, b) => a.id.localeCompare(b.id)),
    workouts: record.workouts.map(w => ({ id: w.id, activity_name: w.activity,
      duration_min: w.duration, calories_burned: w.calories, workout_details: w.details ?? null,
      time_str: w.time ?? null, distance_km: w.distance ?? null, pace_str: w.pace ?? null,
      ...(w.workoutMeta && { workout_meta: w.workoutMeta })
    })).sort((a, b) => a.id.localeCompare(b.id)),
  };
}

function mapRecord(row: any, generation: string | null): DailyRecord {
  return {
    dateStr: row.date, date: new Date(row.date), version: row.version == null ? null : String(row.version),
    generation: generation ?? undefined, steps: row.steps, water: row.water_ml, weight: row.weight,
    meals: (row.meals ?? []).map(mapMeal),
    workouts: (row.workouts ?? []).map((w: any) => ({ id: w.id, activity: w.activity_name,
      duration: w.duration_min, calories: w.calories_burned, muscles: [], details: w.workout_details,
      time: w.time_str, distance: w.distance_km, pace: w.pace_str, ...(w.workout_meta && { workoutMeta: w.workout_meta }) })),
  };
}

// The RPC returns the complete ledger in descending revision order. Never
// reinterpret a truncated or malformed response as an empty manual overlay.
function verifiedRevisions(data: unknown): import('../utils/personalTargets.ts').Revision[] {
  if (!Array.isArray(data) || data.some((row, index) =>
    !row || row.version !== data.length - index ||
    typeof row.day !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(row.day) ||
    !Number.isFinite(Date.parse(row.day)) || new Date(row.day).toISOString().slice(0, 10) !== row.day ||
    (index && row.day > data[index - 1].day) ||
    !parseTargets(row.values) ||
    [row.priorProfile, row.currentProfile].some(profile =>
      profile != null && !['age','height','weight','sex','goal'].every(k => Object.hasOwn(profile, k)))
  )) throw Error('Targets unavailable');
  return data;
}

/** Bind the request to the initiating session: an account change cannot send A's draft with B's JWT. */
export async function personalTargets(userId: string, change?: {
  expected: number; values: import('../utils/personalTargets.ts').Targets; day: string;
}): Promise<import('../utils/personalTargets.ts').Revision[]> {
  const response = await ownedRpc(userId, 'calori_targets_v1', change ? {
    p_expected: change.expected, p_values: change.values, p_day: change.day,
    p_zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  } : {});
  if (response.error) throw new Error('Targets unavailable');
  const rows = verifiedRevisions(response.data);
  if (change && (rows[0]?.version !== change.expected + 1 || rows[0].day !== change.day)) {
    throw Error('Target write not confirmed');
  }
  return rows;
}

type SessionGuard = () => boolean;
function requireActiveSession(active?: SessionGuard) {
  if (active && !active()) throw new RecordPersistenceError('session', 'La sesión cambió antes del envío.');
}

async function ownedRpc(userId: string, name: string, args: Record<string, unknown>, active?: SessionGuard) {
  requireActiveSession(active);
  const { data: { session }, error: sessionError } = await supabase.auth.getSession();
  if (sessionError || !session?.access_token || session.user.id !== userId)
    throw new RecordPersistenceError('session', 'La sesión cambió o venció. Volvé a iniciar sesión antes de guardar.');
  const { data: { user }, error } = await supabase.auth.getUser(session.access_token);
  if (error || user?.id !== userId)
    throw new RecordPersistenceError('session', 'No pudimos validar tu sesión. Tus datos siguen en el formulario.');
  requireActiveSession(active);
  return supabase.rpc(name, args).setHeader('Authorization', 'Bearer ' + session.access_token)
    .abortSignal(AbortSignal.timeout(20000));
}

export async function requestPreferences(owner: string, command: PreferenceCommand): Promise<unknown> {
  const { data, error, status } = await ownedRpc(owner, 'calori_preferences_v1', { p_owner: owner, p_command: command });
  if (error) throw Object.assign(Error('Unconfirmed preferences'), { status });
  return data;
}

function rpcFailure(error: any, status?: number): RecordPersistenceError {
  if (error?.code === 'PT409' || error?.code === '40001')
    return new RecordPersistenceError('conflict', 'Los registros cambiaron en otra pestaña o dispositivo. Se actualizaron los datos; revisá tu borrador antes de volver a guardar.');
  if (error?.code === 'PT503' && error?.message === 'MEAL_MACRO_WRITE_UNAVAILABLE')
    return new RecordPersistenceError('inactive', mealMacrosUnavailableMessage);
  if (error?.code === 'PT503' || error?.code === 'PGRST202')
    return new RecordPersistenceError('inactive', unavailableMessage);
  if (['28000', 'PGRST301', 'PGRST302', 'PGRST303'].includes(error?.code) || status === 401)
    return new RecordPersistenceError('session', 'La sesión venció. Tus datos siguen en el formulario.');
  if (!status || status >= 500 || status === 408)
    return new RecordPersistenceError('ambiguous', 'No pudimos confirmar el guardado. Reintentá: se conservará el mismo intento para evitar duplicados.');
  return new RecordPersistenceError('invalid', 'No se pudo guardar el registro completo. Revisá los datos; tu borrador se conserva.');
}

/** Read fallback is deliberately read-only; there is never a legacy write fallback. */
export async function fetchRecordSnapshot(userId: string, allowLegacyRead = false): Promise<RecordSnapshot> {
  const response = await ownedRpc(userId, 'calori_record_snapshot_v1', {});
  if (response.error) {
    if (allowLegacyRead && response.error.code === 'PGRST202') {
      const { data, error } = await supabase.from('daily_logs').select('*, meals(*), workouts(*)')
        .or(`profile_id.eq.${userId},user_id.eq.${userId}`);
      if (error) throw error;
      return { protocol: 'unavailable', mealMacrosWritable: false, generation: null,
        records: Object.fromEntries((data ?? []).map((row: any) => [row.date, mapRecord(row, null)])) };
    }
    throw rpcFailure(response.error, response.status);
  }
  return parseRecordSnapshot(userId, response.data);
}

function parseRecordSnapshot(userId: string, snapshot: any): RecordSnapshot {
  if (!snapshot || !['prepared', 'atomic', 'read_only'].includes(snapshot.protocol) ||
      typeof snapshot.generation !== 'string' || !uuidPattern.test(snapshot.generation) || !Array.isArray(snapshot.records))
    throw new RecordPersistenceError('invalid', 'La respuesta del registro no es válida. No se confirmó ningún guardado.');
  const records: Record<string, DailyRecord> = {};
  for (const row of snapshot.records) {
    if (row.user_id !== userId || typeof row.version !== 'string' || !versionPattern.test(row.version) || typeof row.date !== 'string' ||
        !Array.isArray(row.meals) || !Array.isArray(row.workouts) ||
        [...row.meals, ...row.workouts].some((child: any) => child.user_id !== userId || child.daily_log_id !== row.id))
      throw new RecordPersistenceError('invalid', 'No pudimos verificar los registros del usuario activo.');
    records[row.date] = mapRecord(row, snapshot.generation);
  }
  return { protocol: snapshot.protocol, mealMacrosWritable: snapshot.protocol === 'atomic' && snapshot.mealMacrosWritable === true,
    estimatedMacrosWritable: snapshot.protocol === 'atomic' && snapshot.mealMacrosWritable === true && snapshot.estimatedMacrosWritable === true,
    generation: snapshot.generation, records };
}

export function createRecordIntent(record: DailyRecord, mealMacrosWritable = false, previousMeals: readonly MealEntry[] = [], estimatedMacrosWritable = false): RecordIntent {
  if (typeof record.generation !== 'string' || !uuidPattern.test(record.generation) ||
      (record.version != null && (typeof record.version !== 'string' || !versionPattern.test(record.version))))
    throw new RecordPersistenceError('inactive', unavailableMessage);
  if (!mealMacrosWritable) assertNoMealMacroChanges(record.meals, previousMeals);
  const payload = recordPayload(record, mealMacrosWritable, estimatedMacrosWritable);
  return { kind: 'save', operationId: crypto.randomUUID(), date: record.dateStr,
    expectedVersion: record.version ?? null, generation: record.generation, payload,
    fingerprint: JSON.stringify({ date: record.dateStr, generation: record.generation, expectedVersion: record.version ?? null, payload }) };
}

export function intentHasMealMacros(intent: RecordIntent): boolean {
  return intent.payload?.meals.some(meal => 'protein_g' in meal || 'carbs_g' in meal || 'fat_g' in meal) ?? false;
}

export function createResetIntent(generation?: string): RecordIntent {
  if (typeof generation !== 'string' || !uuidPattern.test(generation)) throw new RecordPersistenceError('inactive', unavailableMessage);
  return { kind: 'reset', operationId: crypto.randomUUID(), generation, fingerprint: 'reset' };
}

function validReceipt(intent: RecordIntent, receipt: RecordReceipt | null): receipt is RecordReceipt {
  return !!receipt && receipt.operation_id === intent.operationId &&
    typeof receipt.generation === 'string' && uuidPattern.test(receipt.generation) &&
    receipt.generation !== intent.generation &&
    (intent.kind === 'reset' ? Number.isSafeInteger(receipt.deleted_days) && receipt.deleted_days! >= 0
      : (typeof receipt.day_id === 'string' && uuidPattern.test(receipt.day_id) &&
      typeof receipt.version === 'string' && versionPattern.test(receipt.version)));
}

export type IntentOutcome =
  | { status: 'confirmed'; receipt: RecordReceipt; generation: string; snapshot: RecordSnapshot }
  | { status: 'unknown'; receipt: null; generation: string }
  | { status: 'superseded'; receipt: null; generation: string; snapshot: RecordSnapshot };

/** A missing receipt is inconclusive. Only an explicit discard may fence a late sender. */
export async function resolveRecordIntent(owner: string, intent: RecordIntent, mode: 'verify' | 'discard', active?: SessionGuard): Promise<IntentOutcome> {
  const { data, error, status } = await ownedRpc(owner, mode === 'discard'
    ? 'calori_record_discard_v1' : 'calori_record_receipt_v1', {
    p_operation_id: intent.operationId, p_generation: intent.generation, p_date: intent.date ?? null,
    p_expected_version: intent.expectedVersion ?? null, p_day: intent.payload ?? null,
  }, active);
  if (error) throw rpcFailure(error, status);
  if (data?.operation_id !== intent.operationId || typeof data.generation !== 'string' || !uuidPattern.test(data.generation) ||
      (data.status === 'confirmed' ? !validReceipt(intent, data.receipt)
        : !['superseded', 'unknown'].includes(data.status) || data.receipt !== null)) {
    throw new RecordPersistenceError('ambiguous', 'No se pudo verificar el resultado del guardado.');
  }
  if (data.status === 'unknown') return data;
  const snapshot = parseRecordSnapshot(owner, data.snapshot);
  if (snapshot.protocol !== 'atomic' || snapshot.generation !== data.generation ||
      (data.status === 'confirmed' && data.receipt.generation === snapshot.generation &&
        (intent.kind === 'reset' ? Object.keys(snapshot.records).length !== 0 :
          !data.snapshot.records.some((row: any) => row.date === intent.date && row.id === data.receipt.day_id && row.version === data.receipt.version)))) {
    throw new RecordPersistenceError('ambiguous', 'El recibo y la versión del diario no coinciden.');
  }
  return { ...data, snapshot };
}

/** At most one automatic replay, always the identical durable operation ID and parameters. */
export async function commitRecordIntent(userId: string, intent: RecordIntent, active?: SessionGuard): Promise<RecordReceipt> {
  if (intent.discardRequested) throw new RecordPersistenceError('ambiguous', 'Verificá el descarte anterior.');
  let uncertain = intent.mayHaveCommitted === true;
  for (let attempt = 0; attempt < 2; attempt++) {
    let response;
    try {
      response = await ownedRpc(userId, intent.kind === 'save' ? 'calori_save_daily_record_v1' : 'calori_reset_daily_records_v1',
        intent.kind === 'save' ? { p_operation_id: intent.operationId, p_date: intent.date,
          p_expected_version: intent.expectedVersion, p_generation: intent.generation, p_day: intent.payload }
          : { p_operation_id: intent.operationId, p_generation: intent.generation }, active);
    } catch (error) {
      if (error instanceof RecordPersistenceError) {
        if (uncertain) throw rpcFailure(null);
        throw error;
      }
      uncertain = true;
      intent.mayHaveCommitted = true;
      if (attempt === 0) continue;
      throw rpcFailure(error);
    }
    if (response.error) {
      const failure = rpcFailure(response.error, response.status);
      // Auth rejection happens before ledger lookup; it cannot disprove a
      // previous attempt whose response was lost.
      if (uncertain && failure.kind !== 'ambiguous' && response.error.code !== 'PT409')
        throw rpcFailure(null);
      if (failure.kind === 'ambiguous') { uncertain = true; intent.mayHaveCommitted = true; }
      if (failure.kind === 'ambiguous' && attempt === 0) continue;
      throw failure;
    }
    const receipt = response.data;
    intent.mayHaveCommitted = true;
    if (!validReceipt(intent, receipt))
      throw new RecordPersistenceError('ambiguous', 'El servidor no devolvió una confirmación válida. Reintentá el mismo guardado.');
    return receipt;
  }
  throw new RecordPersistenceError('ambiguous', 'No pudimos confirmar el guardado. Tu borrador se conserva.');
}

// Same authenticated transport as personal targets. The RPC takes no owner argument.
type Collection<T> = import('../hooks/useFavorites.ts').LibraryRequest<T>;
export const mealFavorites: Collection<import('./quickMeals.ts').Template> =
  (owner, change) => favoriteRequest(owner, 'calori_meal_favorites_v1', change);
export const workoutFavorites: Collection<import('./quickExercises.ts').ExerciseTemplate> =
  (owner, change) => favoriteRequest(owner, 'calori_workout_favorites_v1', change);

async function favoriteRequest(owner: string, rpc: 'calori_meal_favorites_v1' | 'calori_workout_favorites_v1',
  change?: { expected: number; id?: string; template?: unknown }) {
  const { data, error } = await ownedRpc(owner, rpc, change ? {
    p_expected: change.expected, p_id: change.id ?? null, p_template: change.template ?? null,
  } : {});
  if (error || !Number.isSafeInteger(data?.revision) || !Array.isArray(data.items) ||
      (change && data.revision !== change.expected + 1)) throw Error('Favorites not confirmed');
  return data;
}
