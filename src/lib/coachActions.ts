import { caloriesReferToWhole } from '../utils/mealShareNutrition.ts';
import { shareCalendarText } from '../utils/mealShare.ts';
import { consumptionTiming, missingConsumptionDate, portionFollowup, reviewPortions } from '../utils/mealPortions.ts';
import { mentionsFood } from '../utils/coachFoods.ts';
import { habitDateIssue, entryDateMismatch } from '../utils/coachHabitDate.ts';
import { absoluteWater, groupedInteger, matchesSteps, matchesWeight, waterMatches } from '../utils/coachHabitAmounts.ts';
import { differentSubject, foldRecordText, nonMeasurement, uncertainAmounts, withholdsRecordConsent } from '../utils/coachRecordIntent.ts';
import type { Language } from '../i18n/language.ts';
import { MEAL_MACRO_KEYS, normalizeMacroGrams } from './mealMacros.ts';

export interface DataAction {
  type: 'add_meal' | 'add_workout' | 'set_steps' | 'add_water' | 'set_weight';
  payload: Record<string, unknown>;
  estimated: boolean;
}

export function isValidDateStr(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return year > 0 && month >= 1 && month <= 12 && day >= 1 && day <= days[month - 1];
}

/** Shape validation only. A validated shape is not authorization to propose or execute an action. */
export function parseActionBatch(value: unknown, today: string): DataAction[] {
  if (!Array.isArray(value) || !isValidDateStr(today)) return [];
  const positive = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0;
  const text = (s: unknown) => typeof s === 'string' && s.trim().length > 0;
  const time = (s: unknown) => typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
  const details = (s: unknown) => s === undefined || typeof s === 'string';
  const valid = value.filter((a): a is DataAction => {
    if (!a || typeof a !== 'object' || typeof a.estimated !== 'boolean' ||
      !a.payload || typeof a.payload !== 'object' || Array.isArray(a.payload)) return false;
    const p = a.payload;
    if (Object.keys(a).some(key => !['payload','estimated','type'].includes(key)) ||
        Object.keys(p).some(key => /^(?:(?:user|owner|account|entry|profile)?_?id|unit|units|owner|account)$/i.test(key))) return false;
    if (['set_steps','set_weight','add_water'].includes(a.type) &&
        Object.keys(p).some(key => key !== 'dateStr' && key !== a.type.split('_')[1])) return false;
    if (!isValidDateStr(p.dateStr) || p.dateStr > today ||
      ((a.type !== 'add_meal' && a.type !== 'add_workout') && p.dateStr !== today)) return false;
    switch (a.type) {
      case 'add_meal': return text(p.name) && positive(p.calories) && time(p.time) && details(p.details) &&
        ['Desayuno', 'Almuerzo', 'Merienda', 'Cena', 'Snack'].includes(p.type) &&
        MEAL_MACRO_KEYS.every(key => p[key] === undefined || p[key] === null || p[key] === normalizeMacroGrams(p[key]));
      case 'add_workout': return text(p.activity) && positive(p.calories) && positive(p.duration) && time(p.time) &&
        typeof p.details === 'string' && (p.distance === undefined || positive(p.distance)) && details(p.pace);
      case 'set_steps': return !a.estimated && Number.isSafeInteger(p.steps) && p.steps >= 0;
      case 'add_water': return !a.estimated && positive(p.water) && Number.isSafeInteger(p.water);
      case 'set_weight': return !a.estimated && positive(p.weight);
      default: return false;
    }
  });
  // The confirmation must cover the entire batch, never just its valid subset.
  return valid.length === value.length ? valid : [];
}

type BatchIssue = 'consent' | 'steps' | 'weight' | 'water' | 'duplicate' | 'scope' | 'date' | 'entryDate' | 'waterTotal' | 'uncertain' | 'entry' | 'load';
const questions = {
  es: {
    date: '¿Es de hoy? Para otra fecha, elegila en Inicio y abrí Hábitos.',
    entryDate: '¿Qué día querés registrar? Indicá una sola fecha para este grupo.',
    waterTotal: '¿Querés cambiar el total de agua? Podés editarlo en Inicio → Hábitos. Acá solo sumo consumos nuevos.',
    uncertain: '¿Qué cantidad exacta querés registrar? Indicá también la unidad.',
    entry: '¿Qué comiste o qué ejercicio hiciste? Revisá el tipo de registro y las cantidades.',
    consent: '¿Qué querés registrar y con qué valor?',
    steps: '¿Cuál es el total final de pasos de hoy? Este valor reemplaza el total anterior.',
    load: '¿Querés registrar el entrenamiento? Indicá la actividad, la duración y la hora. Tu peso corporal sigue igual.',
    weight: '¿Cuál es la medición de peso de hoy en kg? El peso base del perfil se conserva.',
    water: '¿Cuántos ml de agua tomaste en cada ocasión? Solo puedo sumar consumos nuevos.',
    duplicate: '¿Querés registrar la misma entrada varias veces? Indicá cuántas y los horarios.',
    scope: '¿Podés separar los registros por día y enviar los hábitos aparte?',
  },
  en: {
    date: 'Is this for today? For a past date, select it in Home and open Habits.',
    entryDate: 'Which day should I use? Specify a single date for this group.',
    waterTotal: 'Want to change your water total? Edit it in Home → Habits. Here I can only add new drinks.',
    uncertain: 'What exact amount would you like to log? Include the unit.',
    entry: 'What did you eat or what exercise did you do? Check the entry type and amounts.',
    consent: 'What would you like to log and how much?',
    steps: 'What is your final step total for today? It will replace your previous total.',
    load: 'Want to log a workout? Include the activity, duration and time. Your body weight is unchanged.',
    weight: 'What is today’s measured weight in kg? Your profile baseline stays the same.',
    water: 'How many ml of water did you drink each time? I can only add new amounts.',
    duplicate: 'Should I include the same entry more than once? Specify how many and at what times.',
    scope: 'Can you separate the entries by day and send habits separately?',
  },
};

export function batchQuestion(issue: BatchIssue, language: Language): string {
  return questions[language][issue];
}

const counts: Readonly<Record<string, number>> = { dos:2, two:2, tres:3, three:3, cuatro:4, four:4 };
const countOf = (value: string) => counts[value] ?? Number(value);
function explicitCopies(text: string, type: DataAction['type'], count: number): boolean {
  const noun = type === 'add_meal' ? /^(?:comidas|platos|meals|dishes)$/ : /^(?:entrenamientos|sesiones|workouts|sessions)$/;
  const repeat = /\b(\d+|dos|two|tres|three|cuatro|four) (?:identical |equal |matching )?(comidas|platos|meals|dishes|entrenamientos|sesiones|workouts|sessions|veces|times)\b/.exec(text);
  if (repeat && countOf(repeat[1]) === count && noun.test(repeat[2])) {
    return /\b(?:iguales|identic[oa]s|mism[oa]s|repetid[oa]s|same|identical|equal|matching|repeated)\b/.test(text);
  }
  if (type === 'add_meal' ? /entrenamiento|workout|sesion/.test(text) : /comida|meal|plato/.test(text)) return false;
  return count === 2 && /\btwice\b/.test(text) ||
    !!repeat && countOf(repeat[1]) === count && /^(?:veces|times)$/.test(repeat[2]);
}

// Preserve contextual follow-ups (a time alone, a previous plate or an
// attachment), but reject a proposal that contradicts an explicit category.
function entryMismatch(entries: DataAction[], text: string, edited: readonly string[], verifiedShare: boolean) {
  const food = mentionsFood(text) || /\b(?:comi|almorce|cene|desayune|merende|plato|comidas?|desayuno|almuerzo|cena|merienda|snack|meal|meals|lunch|dinner|breakfast|ate)\b/.test(text);
  const exercise = /\b(?:entren\w*|sesiones?|ejercicios?|gimnasio|futbol|gym|corri|camine|jugue|natacion|sentadilla\w*|training|workouts?|football|soccer|played|ran|walked|swam|running)\b/.test(text);
  const habit = /\b(?:pasos|steps|peso|pese|weight|weigh|weighed|agua|water)\b/.test(text);
  const workouts = entries.filter(entry => entry.type === 'add_workout');
  if (/\b(?:cuant\w*|how many|how much|did i|have i|deberia|mi objetivo es|my goal is)\b/.test(text)) return true;
  if ((habit || /\b\d+\s*(?:ml|litros?|liters?)\b/.test(text)) && !food && !exercise) return true;
  if (food && !exercise && workouts.length) return true;
  if (exercise && !food && workouts.length !== entries.length) return true;
  // Check user-supplied measurements independently of the model's
  // estimates. Only a deliberate edit in the local card replaces a field.
  if (entries.length === 1 && !edited.includes('calories') && !(verifiedShare && caloriesReferToWhole(text))) {
    const kcal = [...text.matchAll(/\b(\d+(?:[., ]\d+)*)\s*(?:kcal|calorias?|calories?)\b/g)];
    if (kcal.length === 1 && groupedInteger(kcal[0][1]) !== entries[0].payload.calories) return true;
  }
  if (workouts.length === 1) {
    const payload = workouts[0].payload;
    if (!edited.includes('duration')) {
      const clock = text.replace(/\b(?:media hora|half an hour)\b/g,'30 min')
        .replace(/\b(?:una hora|one hour|an hour)\b/g,'1 h');
      const durations = [...clock.matchAll(/\b(\d+(?:[.,]\d+)?)\s*(min(?:s|utos?|utes?)?|h|horas?|hours?)\b/g)];
      if (durations.length > 1) return true;
      if (durations.length === 1) {
        const [,number,unit] = durations[0];
        if (Number(number.replace(',','.')) * (unit.startsWith('h') ? 60 : 1) !== payload.duration) return true;
      }
    }
    if (!edited.includes('distance')) {
      const distances = [...text.matchAll(/\b(\d+(?:[.,]\d+)?)\s*(km|kilometros?|kilometers?|miles?|millas?)\b/g)];
      if (distances.length > 1 || (distances.length === 1 && (distances[0][2].startsWith('m') ||
          Number(distances[0][1].replace(',','.')) !== payload.distance))) return true;
    }
  }
  return false;
}

/** Only compatible, complete proposals reach review. Never deduplicate by
 * silently retaining a subset, or infer user intent from the model's caption. */
export function batchIssue(actions: DataAction[], requestText?: string, today?: string, edited: readonly string[] = [], clarification?: string): BatchIssue | undefined {
  if (!actions.length) return;
  const request = foldRecordText(requestText ?? '');
  const entries = actions.filter(a => a.type === 'add_meal' || a.type === 'add_workout');
  if ((entries.length && entries.length !== actions.length) || new Set(actions.map(a => a.payload.dateStr)).size > 1) return 'scope';

  // In a mixed account only a positively identified personal intake can
  // qualify. Never relax refusal to record, cancellation or receipt checks.
  const targets = actions.every(a => a.type === 'add_meal') ? actions.map(a =>
    ({name:String(a.payload.name),details:String(a.payload.details ?? ''),nutrition:edited.length?undefined:a.payload})) : undefined;
  const portions = targets && reviewPortions(request,targets);
  const personal = portions?.status === 'supported' && portions.personal;
  if (withholdsRecordConsent(request) || (differentSubject(request) && !(personal && portions.mixed))) return 'consent';
  if (portions?.share && portions.status!=='supported' && !edited.length) {
    // A later explicit serving may resolve the quantity only. Still check
    // consent, owner, calendar, category and conflicts in the source turn.
    const answer=clarification && portionFollowup(request,clarification);
    if (!answer || !targets || reviewPortions(answer,targets,[],true).status!=='supported') return 'uncertain';
  }
  const scope=portions?.status==='supported' && (portions.share || portions.corrected) ? shareCalendarText(request.replace(/⁄/g,'/')) : request;
  const target = actions[0].payload.dateStr as string;
  if (!entries.length && habitDateIssue(request, today ?? target)) return 'date';
  if (entries.length && today) {
    const when = personal ? consumptionTiming(scope) : scope;
    if (missingConsumptionDate(scope,when) || entryDateMismatch(when, target, today)) return 'entryDate';
  }
  // Calendar and clock fields are not quantities. Resolve dates before masking.
  const text = scope.replace(/\b\d{4}-\d{2}-\d{2}\b|\b(?:(?:a las?|at) )?\d{1,2}:\d{2}\b/g,' ').replace(/\s+/g,' ');
  // Retain range and uncertainty checks after resolving a correction.
  const resolved = personal && (portions.corrected || portions.mixed);
  if (uncertainAmounts(text, resolved)) return 'uncertain';
  if (entries.length && entryMismatch(entries,text,edited,!!portions?.share && portions.status==='supported' && !edited.length)) return 'entry';

  const steps = actions.filter(a => a.type === 'set_steps');
  const weights = actions.filter(a => a.type === 'set_weight');
  const water = actions.filter(a => a.type === 'add_water').map(a => a.payload.water as number);
  if (steps.length > 1 || (steps.length && requestText !== undefined &&
      !matchesSteps(text, steps[0].payload.steps))) return 'steps';
  if (weights.length > 1 || (weights.length && requestText !== undefined &&
      (/(?:^|[^\p{L}])pesó(?!\p{L})/iu.test(requestText.normalize('NFC')) || !matchesWeight(text, weights[0].payload.weight)))) {
    return /\b(?:sentadillas?|prensa|press|entrene|mancuernas?|series|pesas|peso muerto|levante|squats?|squatted|deadlift|lifted|dumbbells?)\b/.test(text)
      ? 'load' : 'weight';
  }
  if (water.length && absoluteWater(text)) return 'waterTotal';
  if (water.length && (requestText !== undefined || water.length > 1) && !waterMatches(text,water)) return 'water';

  if (!entries.length && nonMeasurement(text)) return 'consent';

  const groups = new Map<string, DataAction[]>();
  for (const entry of entries) {
    const p = entry.payload;
    const name = foldRecordText(String(entry.type === 'add_meal' ? p.name : p.activity));
    // Different serving notes may be the only distinction between two
    // plates at the same sitting. Estimates and macros don't establish identity.
    const detail = entry.type === 'add_meal' ? foldRecordText(String(p.details ?? '')) : p.duration;
    const key = JSON.stringify([entry.type, p.time, name, detail]);
    const group = groups.get(key) ?? [];
    group.push(entry);
    groups.set(key,group);
  }
  // One repetition instruction cannot legitimize multiple unrelated duplicate groups.
  const duplicates = Array.from(groups.values()).filter(group => group.length > 1);
  if (duplicates.length > 1 || (duplicates.length && !explicitCopies(text,duplicates[0][0].type,duplicates[0].length))) {
    return 'duplicate';
  }
}

export function validActions(value: unknown, today: string, requestText?: string, edited: readonly string[] = []): DataAction[] {
  const actions = parseActionBatch(value,today);
  return batchIssue(actions,requestText,today,edited) ? [] : actions;
}
