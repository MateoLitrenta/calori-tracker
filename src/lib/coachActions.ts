import { foldRecordText, withholdsRecordConsent } from '../utils/coachRecordIntent.ts';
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

type BatchIssue = 'consent' | 'steps' | 'weight' | 'water' | 'duplicate' | 'scope';
const questions = {
  es: {
    consent: '¿Qué querés registrar y con qué valor?',
    steps: '¿Cuál es el total final de pasos de hoy? Este valor reemplaza el total anterior.',
    weight: '¿Cuál es la medición de peso de hoy en kg? El peso base del perfil se conserva.',
    water: '¿Cuántos ml de agua tomaste en cada ocasión? Solo puedo sumar consumos nuevos.',
    duplicate: '¿Querés registrar la misma entrada varias veces? Indicá cuántas y los horarios.',
    scope: '¿Podés separar los registros por día y enviar los hábitos aparte?',
  },
  en: {
    consent: 'What would you like to log and how much?',
    steps: 'What is your final step total for today? It will replace your previous total.',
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
const decimal = (value: string) => Number(value.replace(',', '.'));

function matchesSteps(text: string, value: unknown): boolean {
  // The record writer only understands replacement totals. Never convert an
  // increment into a total using a snapshot that may already be stale.
  if (/\b(?:suma(?:me|le|r)?|agrega(?:me|le|r)?|anadi(?:me|le|r)?|add|increase|incrementa|otros|extra|additional|more)\b.{0,32}\b(?:pasos|steps)\b|\b(?:pasos|steps)\s+(?:mas|extra|more|adicionales)\b/.test(text)) return false;
  if (/\b(?:pasos|steps)\b.{0,20}\d+ (?:mas|extra|more)\b/.test(text)) return false;
  const grouped = text.replace(/\b(\d{1,3})[., ](\d{3})\s*(?=pasos|steps)/g,'$1$2 ');
  const totals = [...grouped.matchAll(/(?:(?<![.,])\b(\d+)\s*(?:pasos|steps)\b|\b(?:pasos|steps)(?: de hoy| today)?\s*(?::|=|son|are|a|to)?\s*(\d+)\b)/g)];
  return totals.length === 1 && Number(totals[0][1] ?? totals[0][2]) === value;
}

function matchesWeight(text: string, value: unknown): boolean {
  if (/\b(?:peso (?:base|inicial|del perfil|objetivo|muerto)|(?:base|baseline|starting|profile|goal) weight|lbs?|libras?|pounds?|levante|lifted|bench press|deadlift|mancuernas?|dumbbells?)\b/.test(text)) return false;
  const readings = [...text.matchAll(/(?<![.,])\b(\d+(?:[.,]\d+)?)\s*(?:kgs?|kilos?|kilograms?|kilogramos?)\b/g)];
  if (readings.length) return readings.length === 1 && decimal(readings[0][1]) === value;
  const unlabeled = [...text.matchAll(/\b(?:peso|pese|weight|weigh|weighed)(?: actual| de hoy| today)?\s*(?::|=|de|es|is|in at)?\s*(\d+(?:[.,]\d+)?)\b/g)];
  return unlabeled.length === 1 && decimal(unlabeled[0][1]) === value;
}

// Match independent drinks as a multiset. "250 ml" cannot justify two writes,
// and "two glasses of 250 ml" cannot justify just one 250 ml increment.
function waterMatches(text: string, proposed: number[]): boolean {
  if (/\b(?:total(?: de| of)? (?:agua|water|\d+(?:[.,]\d+)?\s*(?:ml|l|litros?|liters?))|(?:agua|water|ml|litros?|liters?) (?:en total|total|hasta ahora|so far))\b/.test(text)) return false;
  const amounts = new Map<number, number>();
  const normalized = text.replace(/\b(?:medio litro|half a liter|half a litre)\b/g, '0.5 l')
    .replace(/\b(?:un|one|a) (?:litro|liter|litre)\b/g, '1 l')
    .replace(/\b(\d{1,3})[., ](\d{3})\s*(?=ml\b)/g,'$1$2 ');
  for (const match of normalized.matchAll(/\b(?:(\d+|dos|two|tres|three|cuatro|four)\s*(?:(?:vasos?|botellas?|veces|glasses|bottles|times)(?: de| of)?|[x×])\s*)?(\d+(?:[.,]\d+)?)\s*(ml|mililitros?|milliliters?|l|litros?|liters?|litres?)\b(?:\s+(?:(\d+|dos|two|tres|three|cuatro|four) (?:veces|times)|(twice)))?/g)) {
    const converted = decimal(match[2]) * (match[3].startsWith('l') ? 1000 : 1);
    const amount = Math.round(converted);
    if (Math.abs(converted - amount) > 1e-8 || (match[1] && (match[4] || match[5]))) return false;
    const repeat = match[5] ? 2 : countOf(match[1] ?? match[4] ?? '1');
    if (!Number.isSafeInteger(repeat) || repeat < 1) return false;
    amounts.set(amount, (amounts.get(amount) ?? 0) + repeat);
  }
  if (proposed.length === 1) {
    const sum = Array.from(amounts).reduce((total,[amount,count]) => total + amount * count, 0);
    return proposed[0] === sum;
  }
  for (const amount of proposed) {
    const remaining = amounts.get(amount);
    if (!remaining) return false;
    amounts.set(amount, remaining - 1);
  }
  return Array.from(amounts.values()).every(value => value === 0);
}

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

/** Only compatible, complete proposals reach review. Never deduplicate by
 * silently retaining a subset, or infer user intent from the model's caption. */
export function batchIssue(actions: DataAction[], requestText?: string): BatchIssue | undefined {
  if (!actions.length) return;
  if (withholdsRecordConsent(requestText ?? '')) return 'consent';
  const text = foldRecordText(requestText ?? '');
  const entries = actions.filter(a => a.type === 'add_meal' || a.type === 'add_workout');
  if ((entries.length && entries.length !== actions.length) || new Set(actions.map(a => a.payload.dateStr)).size > 1) return 'scope';

  const steps = actions.filter(a => a.type === 'set_steps');
  const weights = actions.filter(a => a.type === 'set_weight');
  const water = actions.filter(a => a.type === 'add_water').map(a => a.payload.water as number);
  const ambiguous = /\d\s*(?:o|or|\/)\s*\d|[-+]\s*\d|\b(?:ayer|yesterday|tomorrow|last night|anoche)\b/.test(text)
    || /\bmanana\b/.test(text.replace(/\b(?:esta|la) manana\b/g, ''));
  if (steps.length > 1 || (steps.length && requestText !== undefined &&
      (ambiguous || !matchesSteps(text, steps[0].payload.steps)))) return 'steps';
  if (weights.length > 1 || (weights.length && requestText !== undefined &&
      (ambiguous || !matchesWeight(text, weights[0].payload.weight)))) return 'weight';
  if (water.length && (requestText !== undefined || water.length > 1) &&
      (ambiguous || !waterMatches(text,water))) return 'water';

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

export function validActions(value: unknown, today: string, requestText?: string): DataAction[] {
  const actions = parseActionBatch(value,today);
  return batchIssue(actions,requestText) ? [] : actions;
}
