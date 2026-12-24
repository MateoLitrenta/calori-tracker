import { liquidFood } from './coachFoods.ts';

// Read the whole numeric token before deciding which interpretation its
// unit permits. In particular a separator is never a place to restart.
type Amount = { raw: string; before: string; after: string };
function quantities(text: string): Amount[] {
  return [...text.matchAll(/\d+(?:[.,' ]\d+)*/g)].map(({ 0:raw, index }) => ({
    raw, before:text.slice(0,index), after:text.slice(index + raw.length),
  }));
}

function unsigned({before,after}: Amount) {
  return !/[+−–—-]\s*$|[.,/]$|\d\s*[.,]\s*$|[a-z]$/.test(before) && !/^(?:\s*[.,]\s*\d|[/%]|\s*[-–—]\s*\d)/.test(after);
}

export function groupedInteger(raw: string) {
  if (/^\d+$/.test(raw)) return Number(raw);
  return /^[1-9]\d{0,2}([., ])\d{3}(?:\1\d{3})*$/.test(raw) ? Number(raw.replace(/[., ]/g,'')) : NaN;
}

function decimal(raw: string) {
  return /^\d+(?:[.,]\d{1,2})?$/.test(raw) ? Number(raw.replace(',', '.')) : NaN;
}

const stepsAfter = /^\s*(?:pasos|steps)\b/;
const stepsBefore = /\b(?:pasos|steps)(?: de hoy| today)?\s*(?:[:,=]|dos puntos|colon)?\s*(?:(?:son|are|a|en|to|de|is)\s+)?$/;
const incompatibleUnit = /^\s*(?:kg|kgs|kilos?|kilograms?|kilogramos?|lb|lbs|pounds?|g|gramos?|km|m|ml|l|litros?|litres?|liters?|min|minutes?|minutos?|kcal|calorias?|calories|miles?|pasos|steps|mil|thousand)\b/;

// The diary writer only supports replacing steps. An additive verb,
// including attached pronouns, is not consent to replace a daily total.
export function stepIncrement(text: string): boolean {
  return /\b(?:sum(?:a|e)\w*|agreg(?:a|ue)\w*|anad[ia]\w*|increment\w*|aument\w*|subi\w*|acumula\w*|add|increase|bump|plus|another|otros|extra|additional|more|mas|adicionales)\b[^;!?]*\b(?:pasos|steps)\b/.test(text)
    || /\b(?:pasos|steps)\b\s*(?:mas|extra|more|adicionales|additional|plus|sum\w*|agreg\w*|anadi\w*|add|increase)\b/.test(text)
    || /\b(?:pasos|steps)\b.{0,24}\d+ (?:mas|extra|more|adicionales)\b/.test(text);
}

export function matchesSteps(text: string, value: unknown): boolean {
  if (stepIncrement(text)) return false;
  if (/\d\s+(?:y|and|plus)\s+(?:otros?|another|an additional)?\s*\d/.test(text)) return false;
  const readings = quantities(text).filter(({before,after}) =>
    stepsAfter.test(after) || (stepsBefore.test(before) && !incompatibleUnit.test(after) && !/^[a-z]/.test(after)));
  return readings.length === 1 && unsigned(readings[0]) && groupedInteger(readings[0].raw) === value;
}

// Kg alone is evidence of mass. Require a personal measurement attached to
// this number, including when a neighbouring clause contains a barbell load.
// A time qualifier belongs to the measurement, on either side of its verb.
// It cannot start a new subject. Folding accents makes "pesó" look like "peso".
const moment = '(?:hoy|esta manana|ahora|today|this morning|now)';
const personal = new RegExp([
  String.raw`(?:^|[.!?,;]\s*|\b(?:y|e|and|anota|registra|actualiza|carga|log|record|set) )`,
  `(?:${moment} )?`,
  '(?:(?:yo )?(?:(?:mi |un )?peso(?: corporal)?|me pese|pese|estoy pesando)',
  '|(?:my )?(?:current )?(?:body )?weight',
  "|(?:i )?(?:just |currently |now )?weigh(?:ed(?: myself| in)?)?|i(?: am|'m) (?:currently )?weighing)",
  `(?: actual| de hoy| ${moment})?`,
  "(?:,? (?:y estoy|and i(?: am|'m| weigh)))?",
  String.raw`\s*[:,=.]?\s*(?:(?:en|de|es|es de|a|at|is|to|in at|of|was) )?$`,
].join(''));
const kilograms = /^\s*(?:kgs?|kilos?|kilograms?|kilogramos?)\b/;
// A separate imperative may refer back to an explicit first-person weigh-in
// today. Require the entire request to describe just that one mass in kg.
const weighedToday = /^(?:(?:hoy|esta manana),? me pese|me pese (?:hoy|esta manana)|(?:today|this morning),? i weighed myself|i weighed myself (?:today|this morning))(?:[.,;:!] *| (?:y|and) )/;
const weightCommand = /^(?:(?:anota|registra|guarda|carga)(?:me)?|log|record|save) $/;
const weightRequest = /^(?:¿?(?:podes|puedes|podrias) (?:anotar|registrar|guardar|cargar)|(?:can|could) you (?:please )?(?:log|record|save)) $/;
function commandedWeight({before, after}: Amount): boolean {
  const declaration = weighedToday.exec(before);
  const unit = kilograms.exec(after);
  if (!declaration || !unit) return false;
  // Courtesy can surround the command, never mask a negation, change the
  // owner or hide trailing instructions. Only the request form permits '?'.
  const command = before.slice(declaration[0].length).replace(/^(?:por favor|porfa|please),? /, '');
  const end = after.slice(unit[0].length).replace(/^,? (?:por favor|porfa|please|gracias|thanks|thank you)\b/, '');
  return weightCommand.test(command) && /^[.!]?$/.test(end)
    || weightRequest.test(command) && /^[.!?]?$/.test(end);
}
export function matchesWeight(text: string, value: unknown): boolean {
  if (/\b(?:peso (?:base|inicial|del perfil|objetivo)|(?:base|baseline|starting|profile|goal) weight|antes pesaba|used to weigh)\b/.test(text)) return false;
  const tokens = quantities(text);
  if (tokens.length === 1 && commandedWeight(tokens[0])) {
    return unsigned(tokens[0]) && decimal(tokens[0].raw) === value;
  }
  const readings = tokens.filter(token => personal.test(token.before));
  if (readings.length !== 1) return false;
  const reading = readings[0];
  // A bare load label after an activity (e.g. "Squats. Weight: 80 kg")
  // requires clarification. A separate first-person measurement remains valid.
  if (/\b(?:sentadillas?|peso muerto|mancuernas?|prensa|series|press|squats?|deadlift|dumbbells?|bench|sets)\b/.test(reading.before)
      && /[.,;!]\s*(?:peso|weight)\s*[:=]?\s*$/.test(reading.before)) return false;
  if (/\bwas $/.test(reading.before) && !/\b(?:today|this morning)\b/.test(text)) return false;
  // A second unqualified mass could be another measurement. Only ignore
  // it if the surrounding clause actually attributes it to something else.
  for (const other of tokens) {
    if (reading === other) continue;
    const unqualified = /^\s*(?:$|[.!?,;])/.test(other.after) && !stepsBefore.test(other.before);
    if (!kilograms.test(other.after) && !/^\s*(?:lbs?|libras?|pounds?)\b/.test(other.after) && !unqualified) continue;
    const prefix = other.before.split(/\d+|[,;.!]/).at(-1) ?? '';
    if (!/\b(?:con|levante|sentadillas?|prensa|series?|mancuernas?|peso muerto|cargue|compre|comi|ate|lifted|squats?|squatted|bench|deadlift|dumbbells?|with|bought)\b/.test(prefix)) return false;
  }
  const tail = reading.after.replace(kilograms,'');
  if (incompatibleUnit.test(tail) || /^ *[a-z]/.test(tail) &&
      !/^\s+(?:hoy|esta|ahora|today|this|now|por la|en ayunas|y|e|and|please|por favor|gracias|thanks|pero|but)\b/.test(tail)) return false;
  return unsigned(reading) && decimal(reading.raw) === value;
}

export function absoluteWater(text: string): boolean {
  return /\b(?:llevo|acumule|acumulad[oa]s?|hasta ahora|hasta el momento|en total|total(?:es)?(?: de hoy| for today)?(?! (?:de )?(?:[\d., ]+ )?(?:pasos|steps)\b)|corregi\w*|corrige\w*|reemplaza\w*|ajusta\w*|establece\w*|actualiza\w*|cambia\w*|deja\w*|so far|altogether|correct|replace|edit|set|change|update|adjust)\b/.test(text);
}

const multipliers: Readonly<Record<string, number>> = { un:1, one:1, dos:2, two:2, tres:3, three:3, cuatro:4, four:4, cinco:5, five:5, seis:6, six:6 };
const times = (word: string) => multipliers[word] ?? Number(word);
const liquid = /^\s*(ml|mililitros?|milliliters?|millilitres?|l|litros?|liters?|litres?)\b/;

// Every proposed increment must account for a distinct drink or represent
// their exact sum. A second number alone does not establish addition.
export function waterMatches(text: string, proposed: number[]): boolean {
  const normalized = text.replace(/\b(?:medio litro|half (?:a |one )?lit(?:er|re))\b/g, '0.5 l')
    .replace(/\b(?:un|one|a|dos|two|tres|three|cuatro|four) (?:litros?|liters?|litres?)\b/g,
      match => (multipliers[match.split(' ')[0]] ?? 1) + ' l');
  if (/\b(?:compre|bought|comprar|buy|derrame|spilled|prepare|recipe|receta|contiene|contains|capacity|capacidad)\b/.test(normalized) || liquidFood(normalized)) return false;
  // A container size, recipe or third person's drink isn't a new
  // consumption. Permit shorthand amounts as well as explicit log requests.
  if (!/\b(?:tome|bebi|consumi|hidrate|tomar|beber|drank|drunk|had|anota\w*|registra\w*|carga\w*|suma\w*|agrega\w*|anadi\w*|log|add|record|track)\b/.test(normalized) &&
      !/^(?:agua|water|(?:un|one|dos|two|tres|three|cuatro|four) (?:vasos?|glasses?|botellas?|bottles?)|\d)/.test(normalized)) return false;
  if (/\d+\s+(?:y|and|plus|mas)\s+(?:otros?|another)?\s*\d/.test(normalized)) return false;
  const amounts = new Map<number, number>();
  let previousEnd = 0;
  for (const token of quantities(normalized)) {
    const { raw, before, after } = token;
    const unit = liquid.exec(after);
    if (!unit) continue;
    const prefix = before.slice(previousEnd);
    const suffix = after.slice(unit[0].length);
    if (!unsigned(token) && !/\d[x×]$/.test(before)) return false;
    if (/^ (?:de|of) (?!agua\b|water\b|hoy\b|today\b)/.test(suffix)) return false;
    if (previousEnd && !/(?:\b(?:y|e|and|luego|despues|then|later|otros?|another|plus|mas|tambien|also)\b|\+)/.test(prefix)) return false;
    const pack = /\b(?<![.,])(\d+|un|one|dos|two|tres|three|cuatro|four|cinco|five|seis|six)\s*(?:(?:vasos?|botellas?|veces|glasses|bottles?|times)(?: de| of)?|[x×])\s*$/.exec(prefix);
    const frequency = /^ (?:(\d+|dos|two|tres|three|cuatro|four|cinco|five|seis|six) (?:veces|times)|(twice))\b/.exec(suffix);
    if (pack && frequency) return false;
    if (!pack && /\b(?:vasos|botellas|glasses|bottles|veces|times)\b/.test(prefix)) return false;
    if (!frequency && /^ [a-z]+ (?:veces|times)\b/.test(suffix)) return false;
    if (/\b(?:y|and) (?:otro|otra|another|un|a|una) (?:vaso|botella|glass|bottle)\b(?!.*\d)/.test(suffix)) return false;
    const count = frequency?.[2] ? 2 : times(pack?.[1] ?? frequency?.[1] ?? '1');
    const liters = /^0[.,]\d{3}$/.test(raw) ? Number(raw.replace(',','.')) : decimal(raw);
    const converted = unit[1].startsWith('l') ? liters * 1000 : groupedInteger(raw);
    const amount = Math.round(converted);
    if (!Number.isSafeInteger(count) || count < 1 || !Number.isSafeInteger(amount) || amount < 1 ||
        Math.abs(converted - amount) > 1e-8) return false;
    amounts.set(amount, (amounts.get(amount) ?? 0) + count);
    previousEnd = before.length + raw.length + unit[0].length;
  }
  if (proposed.length === 1) {
    const sum = Array.from(amounts).reduce((total,[amount,count]) => total + amount * count, 0);
    return Number.isSafeInteger(sum) && proposed[0] === sum;
  }
  for (const amount of proposed) {
    const remaining = amounts.get(amount);
    if (!remaining) return false;
    amounts.set(amount, remaining - 1);
  }
  return Array.from(amounts.values()).every(value => value === 0);
}
