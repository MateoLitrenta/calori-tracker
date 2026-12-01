import { coachDates } from '../src/utils/coachDates.ts';
import { classifyGoalActivity, goalPresetRange, isGoalDate, isGoalStartAllowed, parseGoalValues,
  type CoachGoalValues, type WorkoutGoalActivity } from '../src/utils/coachGoals.ts';

type Message = { role: string; text: string };
type Period = { startDate: string; endDate: string };
type Draft = { target: number; activity?: WorkoutGoalActivity; weekly: boolean; period?: Period };
export type WorkoutGoalConversation =
  | { values: CoachGoalValues; valuesList?: never; reply?: never }
  | { values?: never; valuesList: CoachGoalValues[]; reply?: never }
  | { values?: never; valuesList?: never; reply: string };
const normalize = (text: string) => text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim().replace(/[.!?]+$/, '');
const counts: Record<string, number> = { un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10 };
const count = '(\\d{1,3}|un|uno|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez)';
const asCount = (value: string) => counts[value] ?? Number(value);
const months = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const month = `(?:${months.join('|')})(?: (?:de )?\\d{4})?`;
const monthNamePattern = `(?:${months.join('|')})`;
const naturalRange = `del \\d{1,2}(?: de ${monthNamePattern}(?: (?:de )?\\d{4})?)? al \\d{1,2} de ${monthNamePattern}(?: (?:de )?\\d{4})?`;
const naturalRangePattern = new RegExp(`^del (\\d{1,2})(?: de (${months.join('|')})(?: (?:de )?(\\d{4}))?)? al (\\d{1,2}) de (${months.join('|')})(?: (?:de )?(\\d{4}))?$`);
const periodText = `(?:(?:los )?proximos ${count} dias|esta semana|este mes|(?:el )?proximo mes|(?:el )?(?:mes de )?${month}|del \\d{4}-\\d{2}-\\d{2} al \\d{4}-\\d{2}-\\d{2}|${naturalRange})`;
const requestStart = `^quiero (?:(?:hacer|completar|realizar|(?:establecer|crear|definir|fijar) un objetivo de|un objetivo de|una meta de) )?(?:${count} (?:sesiones de entrenamiento|entrenamientos?)|(?:entrenar|ir al gimnasio) ${count} veces)(?: en total)?`;
const request = new RegExp(`${requestStart}( por semana| a la semana)?(?: (?:durante |para |en )?(${periodText}))?$`);
// An incomplete date range may retain the explicitly requested count, but it
// can only ask for clarification, never produce a commitment from model data.
const dateToken = `(?:\\d{1,4}(?:[-/]\\d{1,4}){0,2}|de|al|${monthNamePattern})`;
const unclearRangeRequest = new RegExp(`${requestStart} (del ${dateToken}(?: ${dateToken})*)$`);
const nonCommittingRange = /["“”«»]|\b(?:no|nunca|tampoco|si|quizas|tal vez|o|pero)\b/;
const clarifyPeriod = new RegExp(`^(?:(?:perdon,? )?(?:(?:es|era) para |quise decir |para |durante |en )?)(${periodText})(?:,? no (?:${periodText}))?$`);
const totalChoice = new RegExp(`^(?:quiero|prefiero|acepto) (?:una meta|un objetivo) total de ${count} (?:sesiones|entrenamientos)(?: (?:durante |para |en )?(${periodText}))?(?:,? (?:sin exigir|sin tener que cumplir) (?:tres|\\d+) (?:sesiones|veces) (?:por|cada) semana)?$`);
const weeklyChoice = new RegExp(`^(?:quiero|prefiero|acepto) (?:la opcion semanal|un objetivo semanal)(?: (?:de )?${count} sesiones)?(?: (?:durante|para) (?:los )?proximos siete dias)?$`);
const saveReference = /^(?:¿)?(?:quiero guardar (?:mi|el) objetivo(?: que acabamos de definir)?|(?:podes|puedes) guardar mi objetivo|guardar mi objetivo)$/;
const noOtherGoals = /^(?:no,? )?(?:no quiero otras metas|no quiero otros objetivos|solo (?:esa meta|ese objetivo))$/;
const goalLead = /^quiero (?:(?:hacer|completar|realizar|alcanzar|(?:establecer|crear|definir|fijar) un objetivo de|un objetivo de|una meta de) )?/;
const workoutTerm = new RegExp(`^${count} (?:entrenamientos?|sesiones?)(?: (?:de|en) (.+))?$`);
const activityVerb = new RegExp(`^(ir al gimnasio|jugar al futbol|correr|trotar|nadar|caminar) ${count} veces$`);
const stepTerm = new RegExp(`^${count} dias (?:de|con) (?:al menos )?([0-9.]{3,7}) pasos$`);
const periodSuffix = new RegExp(` (?:durante |para |en )?(?<period>${periodText})$`);
const exerciseSelection = new RegExp(`^${count} (?:entrenamientos?|sesiones?) (?:de|en) (?!(?:entrenamiento|total)(?: |$))`);

function period(value: string, today: string): Period | undefined {
  const relative = value.match(new RegExp(`^(?:los )?proximos ${count} dias$`));
  if (relative) {
    const days = asCount(relative[1]);
    if (days < 1 || days > 31) return;
    return { startDate: today, endDate: coachDates(today, 1, -(days - 1))[0] };
  }
  if (value === 'esta semana') return goalPresetRange('week', today);
  if (value === 'este mes') return goalPresetRange('month', today);
  if (/^(?:el )?proximo mes$/.test(value)) return goalPresetRange('next_month', today);
  const dates = value.match(/^del (\d{4}-\d{2}-\d{2}) al (\d{4}-\d{2}-\d{2})$/);
  if (dates) return { startDate: dates[1], endDate: dates[2] };
  const natural = value.match(naturalRangePattern);
  if (natural) {
    // A final explicit year is shared only within that same calendar year.
    // Crossing December/January requires both years; never roll one silently.
    const endYear = natural[6];
    if (!endYear) return;
    const startYear = natural[3] ?? endYear;
    const date = (day: string, name: string, year: string) =>
      `${year}-${String(months.indexOf(name) + 1).padStart(2, '0')}-${day.padStart(2, '0')}`;
    return { startDate: date(natural[1], natural[2] ?? natural[5], startYear),
      endDate: date(natural[4], natural[5], endYear) };
  }
  const namedMonth = value.match(new RegExp(`^(?:el )?(?:mes de )?(${months.join('|')})(?: (?:de )?(\\d{4}))?$`));
  if (!namedMonth) return;
  // An omitted year means the current year, never a silently rolled-over year.
  const year = Number(namedMonth[2] ?? today.slice(0, 4)), index = months.indexOf(namedMonth[1]);
  const startDate = `${String(year).padStart(4, '0')}-${String(index + 1).padStart(2, '0')}-01`;
  const end = new Date(startDate + 'T12:00:00Z'); end.setUTCMonth(index + 1, 0);
  if (!Number.isFinite(end.getTime())) return;
  return { startDate, endDate: end.toISOString().slice(0, 10) };
}

type GoalTerm = { type: 'workout_sessions' | 'step_days'; target: number; stepThreshold: number | null;
  activity?: WorkoutGoalActivity; periodText?: string };

function parseGoalTerm(text: string): GoalTerm | undefined {
  const suffix = text.match(periodSuffix);
  const term = (suffix ? text.slice(0, suffix.index) : text).replace(/ en total$/, '');
  const requestedPeriod = suffix?.groups?.period;
  const step = term.match(stepTerm);
  if (step) {
    const threshold = /^(?:\d+|\d{1,3}(?:\.\d{3})+)$/.test(step[2]) ? Number(step[2].replace(/\./g, '')) : NaN;
    return { type: 'step_days', target: asCount(step[1]), stepThreshold: threshold, periodText: requestedPeriod };
  }
  const verb = term.match(activityVerb);
  if (verb) {
    const activity = classifyGoalActivity(verb[1].replace(/^(?:ir|jugar) al /, ''));
    if (activity) return { type: 'workout_sessions', target: asCount(verb[2]), stepThreshold: null, activity, periodText: requestedPeriod };
  }
  const workout = term.match(workoutTerm);
  if (!workout) return;
  const [, target, label] = workout;
  const activity = label && label !== 'entrenamiento' ? classifyGoalActivity(label) : undefined;
  if (label && label !== 'entrenamiento' && !activity) return;
  return { type: 'workout_sessions', target: asCount(target), stepThreshold: null,
    ...(activity ? { activity } : {}), periodText: requestedPeriod };
}

// An explicit list may share a trailing period. A list with individual
// periods must name every period, so an ambiguous term cannot inherit one.
function explicitGoalTerms(text: string): GoalTerm[] | undefined {
  const lead = text.match(goalLead);
  if (!lead) return;
  const requestBody = text.slice(lead[0].length);
  if (nonCommittingRange.test(text)) return exerciseSelection.test(requestBody) ? [] : undefined;
  const parts = requestBody.split(/,\s*(?:y\s+)?|\s+y\s+/);
  const containsSelection = parts.some(part => exerciseSelection.test(part));
  if (parts.length > 8) return containsSelection ? [] : undefined;
  const terms = parts.map(parseGoalTerm);
  if (terms.some(term => !term)) return containsSelection ? [] : undefined;
  const parsed = terms as GoalTerm[];
  if (parsed.length === 1 && parsed[0].type === 'workout_sessions' && !parsed[0].activity) return;
  const shared = parsed.at(-1)?.periodText;
  if (shared && parsed.slice(0, -1).every(term => !term.periodText)) {
    return parsed.map(term => ({ ...term, periodText: shared }));
  }
  return parsed;
}

function resolveExplicitTerms(terms: GoalTerm[], today: string): WorkoutGoalConversation {
  if (!terms.length) return { reply: 'No pude verificar todas las actividades y períodos de esta solicitud. Indicame la cantidad, la actividad registrada que querés seguir y el período de cada objetivo. Todavía no se guardó ningún objetivo.' };
  const values: CoachGoalValues[] = [];
  for (const { periodText: requested, ...term } of terms) {
    if (!requested) return { reply: 'Indicame el período de cada objetivo. Todavía no se guardó ningún objetivo.' };
    const dates = period(requested, today);
    const goal = dates && parseGoalValues({ ...term, ...dates });
    if (!goal) return { reply: 'Revisá la cantidad, la actividad y las fechas. El período debe tener de 1 a 31 días. Todavía no se guardó ningún objetivo.' };
    if (!isGoalStartAllowed(goal, today)) return { reply: 'Revisá el período. Puede comenzar este mes, en los últimos 7 días o hasta 31 días hacia adelante, y tiene que incluir hoy o una fecha futura. Todavía no se guardó ningún objetivo.' };
    values.push(goal);
  }
  if (new Set(values.map(goal => JSON.stringify(goal))).size !== values.length)
    return { reply: 'Hay objetivos iguales en la solicitud. Indicame cuáles querés seguir. Todavía no se guardó ningún objetivo.' };
  return values.length === 1 ? { values: values[0] } : { valuesList: values };
}

// Only complete, allowlisted user statements contribute values. Bot replies are
// never evidence of intent or persistence. An unrelated/ambiguous user turn
// breaks the draft instead of borrowing a stale goal from another topic.
export function workoutGoalConversation(messages: Message[], today: string): WorkoutGoalConversation | undefined {
  if (!isGoalDate(today)) return;
  let draft: Draft | undefined;
  let explicitTerms: GoalTerm[] | undefined;
  let invalidPeriod = false;
  let unclearRange = false;
  for (const message of messages) {
    if (message.role !== 'user') continue;
    const text = normalize(message.text).replace(/(?: y guardarlo en calori|\. quiero guardarlo en calori(?: para que puedas hacer seguimiento de mi progreso)?)$/, '')
      .replace(/ (?:comenzando|empezando) hoy$/, '');
    const terms = explicitGoalTerms(text);
    if (terms) {
      draft = undefined;
      explicitTerms = terms;
      continue;
    }
    if (explicitTerms) {
      const correction = text.match(clarifyPeriod);
      if (correction && new Set(explicitTerms.map(term => term.periodText)).size === 1) {
        explicitTerms = explicitTerms.map(term => ({ ...term, periodText: correction[1] }));
        continue;
      }
      if (saveReference.test(text) || noOtherGoals.test(text)) continue;
      explicitTerms = undefined;
    }
    const initial = text.match(request);
    if (initial) {
      // periodText contains its own count capture after the two target captures.
      const target = asCount(initial[1] ?? initial[2]);
      const periodValue = initial[4];
      draft = { target, ...(initial[2] && text.includes('ir al gimnasio') ? { activity: 'gym' } : {}),
        weekly: !!initial[3], period: periodValue ? period(periodValue, today) : undefined };
      invalidPeriod = !!periodValue && !draft.period;
      unclearRange = invalidPeriod && periodValue.startsWith('del ');
      continue;
    }
    const incomplete = text.match(unclearRangeRequest);
    if (incomplete && !nonCommittingRange.test(text)) {
      draft = { target: asCount(incomplete[1] ?? incomplete[2]), ...(incomplete[2] && text.includes('ir al gimnasio') ? { activity: 'gym' } : {}), weekly: false };
      invalidPeriod = true; unclearRange = true;
      continue;
    }
    if (!draft) continue;
    const correction = text.match(clarifyPeriod);
    const total = text.match(totalChoice);
    const weekly = text.match(weeklyChoice);
    if (correction) {
      draft.period = period(correction[1], today); invalidPeriod = !draft.period;
      unclearRange = invalidPeriod && correction[1].startsWith('del ');
    } else if (total) {
      draft.target = asCount(total[1]); draft.weekly = false;
      if (total[2]) { draft.period = period(total[2], today); invalidPeriod = !draft.period;
        unclearRange = invalidPeriod && total[2].startsWith('del '); }
    } else if (weekly) {
      // Choosing the offered weekly alternative is explicit consent to a NEW
      // seven-day period starting today, not a monthly recurrence conversion.
      if (weekly[1]) draft.target = asCount(weekly[1]);
      draft.weekly = false; draft.period = period('proximos siete dias', today); invalidPeriod = false; unclearRange = false;
    } else if (!saveReference.test(text) && !noOtherGoals.test(text)) {
      draft = undefined; invalidPeriod = false; unclearRange = false;
    }
  }
  if (explicitTerms) return resolveExplicitTerms(explicitTerms, today);
  if (!draft) return;
  if (unclearRange) return { reply: `Conservo tu meta de ${draft.target} sesiones. Para confirmar ese rango, usá fechas completas con el formato «del AAAA-MM-DD al AAAA-MM-DD», o indicá día, mes y año. Si cambia el año, escribilo en ambas fechas. Todavía no se guardó ningún objetivo.` };
  if (invalidPeriod) return { reply: 'El período debe tener entre 1 y 31 días y fechas válidas. ¿Qué fechas querés usar? Todavía no se guardó ningún objetivo.' };
  if (draft.period && !parseGoalValues({ type: 'workout_sessions', target: 1, ...draft.period, stepThreshold: null })) {
    return { reply: `Conservo tu meta de ${draft.target} sesiones. El período debe tener entre 1 y 31 días con fechas válidas y ordenadas. Revisá las fechas o usá el formato «del AAAA-MM-DD al AAAA-MM-DD»; todavía no se guardó ningún objetivo.` };
  }
  if (draft.period && draft.period.endDate < today) return { reply: 'Ese período ya pasó. Conservo la meta que pediste: ¿qué período futuro querés usar? Todavía no se guardó ningún objetivo.' };
  if (draft.weekly) return { reply: `Pediste ${draft.target} sesiones por semana. Calori guarda un total de sesiones por período y no puede exigir una frecuencia cada semana. Podés elegir un objetivo semanal de ${draft.target} sesiones en los próximos 7 días, o indicar y aceptar un total para el mes, sin exigir esa frecuencia semanal. ¿Cuál preferís? Todavía no se guardó ningún objetivo.` };
  if (!draft.period) return { reply: `Conservo tu meta de ${draft.target} sesiones. ¿Qué período o fechas querés usar? Todavía no se guardó ningún objetivo.` };
  const values = parseGoalValues({ type: 'workout_sessions', target: draft.target, ...draft.period,
    stepThreshold: null, ...(draft.activity ? { activity: draft.activity } : {}) });
  if (!values) return { reply: 'La meta debe ser de 1 a 31 sesiones en un período de 1 a 31 días con fechas válidas. ¿Qué valores querés usar? Todavía no se guardó ningún objetivo.' };
  if (!isGoalStartAllowed(values, today)) return { reply: 'El inicio debe estar dentro de este mes, los últimos 7 días o los próximos 31 días. ¿Qué fechas querés usar? Conservo la cantidad de sesiones; todavía no se guardó ningún objetivo.' };
  return { values };
}
