import { coachDates } from '../src/utils/coachDates.ts';
import { classifyGoalActivity, goalPresetRange, isGoalDate, isGoalStartAllowed, parseGoalValues, WORKOUT_GOAL_ACTIVITIES,
  type CoachGoalValues, type WorkoutGoalActivity } from '../src/utils/coachGoals.ts';

type Message = { role: string; text: string };
type Period = { startDate: string; endDate: string };
type Draft = { target: number; activity?: WorkoutGoalActivity; weekly: boolean; period?: Period };
export type WorkoutGoalConversation =
  | { values: CoachGoalValues; valuesList?: never; reply?: never }
  | { values?: never; valuesList: CoachGoalValues[]; reply?: never }
  | { values?: never; valuesList?: never; reply: string };
// Remove affirmative leads before folding accents, so conditional «si» stays visible.
export function stripAffirmation(text: string) {
  return text.normalize('NFC').trim().replace(/^(?:(?:ahora\s+sí|sí|dale)(?:\s*,\s*|\s+(?=\S)))+/iu, '');
}
const affirmativeOnly = /^(?:(?:ahora\s+)?sí|dale)[.!]*$/iu;
const goalTypos: Record<string, string> = {
  gimnacio: 'gimnasio', gimansio: 'gimnasio', gimnasoi: 'gimnasio', gymnasio: 'gimnasio',
  runing: 'running', runnig: 'running',
  diciemrbe: 'diciembre', dicimebre: 'diciembre', diciembe: 'diciembre', dicienbre: 'diciembre',
  seciones: 'sesiones', sesioens: 'sesiones',
};
const normalize = (text: string) => stripAffirmation(text).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/\s+/g, ' ').trim().replace(/[.!?]+$/, '')
  .replace(/\b\w+\b/g, word => Object.hasOwn(goalTypos, word) ? goalTypos[word] : word);
const counts: Record<string, number> = { un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10,
  once: 11, doce: 12, trece: 13, catorce: 14, quince: 15, dieciseis: 16, diecisiete: 17, dieciocho: 18, diecinueve: 19, veinte: 20,
  veintiuno: 21, veintidos: 22, veintitres: 23, veinticuatro: 24, veinticinco: 25, veintiseis: 26, veintisiete: 27,
  veintiocho: 28, veintinueve: 29, treinta: 30, 'treinta y uno': 31 };
const count = `(\\d{1,3}|${Object.keys(counts).join('|')})`;
const asCount = (value: string) => counts[value] ?? Number(value);
const months = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const month = `(?:${months.join('|')})(?: (?:de )?\\d{4})?`;
const monthNamePattern = `(?:${months.join('|')})`;
const naturalRange = `del \\d{1,2}(?: de ${monthNamePattern}(?: (?:de )?\\d{4})?)? al \\d{1,2} de ${monthNamePattern}(?: (?:de )?\\d{4})?`;
const naturalRangePattern = new RegExp(`^del (\\d{1,2})(?: de (${months.join('|')})(?: (?:de )?(\\d{4}))?)? al (\\d{1,2}) de (${months.join('|')})(?: (?:de )?(\\d{4}))?$`);
const monthDeadline = '(?:(?:antes de(?:l)?|hasta(?: el)?) fin(?:al)? (?:de(?:l)? mes|de este mes)|(?:antes de que|hasta que) (?:termine|acabe) el mes|(?:lo que (?:queda|resta)|(?:el )?resto) (?:del mes|de este mes))';
const monthDeadlinePattern = new RegExp(`^${monthDeadline}$`);
const periodText = `(?:${monthDeadline}|(?:los )?proximos ${count} dias|esta semana|este mes|(?:el )?proximo mes|(?:el )?(?:mes de )?${month}|del \\d{4}-\\d{2}-\\d{2} al \\d{4}-\\d{2}-\\d{2}|${naturalRange})`;
const requestStart = `^quiero (?:(?:hacer|completar|realizar|(?:establecer|crear|definir|fijar) un objetivo de|un objetivo de|una meta de) )?(?:${count} (?:sesiones de entrenamiento|entrenamientos?)|(?:entrenar|ir al gimnasio) ${count} veces)(?: en total)?`;
const request = new RegExp(`${requestStart}( por semana| a la semana)?(?: (?:durante |para |en )?(${periodText}))?$`);
// An incomplete date range may retain the explicitly requested count, but it
// can only ask for clarification, never produce a commitment from model data.
const dateToken = `(?:\\d{1,4}(?:[-/]\\d{1,4}){0,2}|de|al|${monthNamePattern})`;
const unclearRangeRequest = new RegExp(`${requestStart} (del ${dateToken}(?: ${dateToken})*)$`);
const nonCommittingRange = /["“”«»]|\b(?:no|nunca|tampoco|si|quizas|tal vez|o|pero|supongamos|hipoteticamente)\b|\bsin (?:guardar|registrar|aceptar)\b/;
const clarifyPeriod = new RegExp(`^(?:(?:perdon,? )?(?:(?:es|era) para |quise decir |para |durante |en )?)(${periodText})(?:,? no (?:${periodText}))?$`);
const totalChoice = new RegExp(`^(?:quiero|prefiero|acepto) (?:una meta|un objetivo) total de ${count} (?:sesiones|entrenamientos)(?: (?:durante |para |en )?(${periodText}))?(?:,? (?:sin exigir|sin tener que cumplir) (?:tres|\\d+) (?:sesiones|veces) (?:por|cada) semana)?$`);
const weeklyChoice = new RegExp(`^(?:quiero|prefiero|acepto) (?:la opcion semanal|un objetivo semanal)(?: (?:de )?${count} sesiones)?(?: (?:durante|para) (?:los )?proximos siete dias)?$`);
const saveReference = /^(?:¿)?(?:quiero guardar (?:mi|el) objetivo(?: que acabamos de definir)?|(?:podes|puedes) guardar mi objetivo|guardar mi objetivo)$/;
const noOtherGoals = /^(?:no,? )?(?:no quiero otras metas|no quiero otros objetivos|solo (?:esa meta|ese objetivo))$/;
const desire = /^(?:quiero|necesito|deseo|me gustaria|me propongo|quisiera|me quiero) /;
const creationVerb = /^(?:agreg(?:ar|a(?:me)?)|cre(?:ar|a(?:me)?)|carg(?:ar|a(?:me)?)|registr(?:ar|a(?:me)?)|establec(?:er|e(?:me)?)|defin(?:ir|i(?:me)?|e(?:me)?)|fij(?:ar|a(?:me)?)|(?:poner|marcar|plantear|proponer|fijar)me) /;
const singleHeader = /^(?:un(?: nuevo)? objetivo|una(?: nueva)? meta)(?: (?:de|para) (.+))?$/;
const batchHeader = new RegExp(`^${count} (?:nuev[oa]s )?(?:objetivos|metas)(?: (?:deportiv[oa]s|de entrenamiento))?(?:[:,] ?| (?:que|con) |$)(.*)$`);
const goalObject = new RegExp(`^(?:como )?(?:(?:${count}|mis?|unas|unos|algunos|algunas) )?(?:nuev[oa]s? )?(?:objetivos?|metas?)\\b`);
const personalGoal = /^(?:mi (?:objetivo|meta) (?:es|seria)(?: que)?|me (?:pongo|marco|propongo) (?:como|por) (?:meta|objetivo)) /;
const personalCreation = /^(?:poner|marcar|plantear|proponer|fijar)(?:me)? (?:como|por) (?:meta|objetivo)(?: |$)/;
const enumeration = /^(?:(?:(?:(?:el |la )?(?:primer[oa]?|segund[oa]|tercer[oa]?)|un[oa]|otr[oa]|(?:el |la )otr[oa])(?: (?:es(?: que)?|que sea|de))|por (?:un|otro) lado),? )/;
const activityNoun = '(?:en(?: el| la)?|de|al|a la)';
const workoutTerm = new RegExp(`^${count} (?:entrenamientos?|sesiones?|veces)(?: ${activityNoun} (.+))?$`);
const activityFirst = new RegExp(`^(.+?) (?:de )?${count} (?:entrenamientos?|sesiones?|veces)$`);
const activityVerb = new RegExp(`^(ir al (?:gimnasio|gym)|jugar al futbol|(?:salir a )?(?:correr|trotar|nadar|caminar)) ${count} veces$`);
const activityAfterVerb = new RegExp(`^(?:ir|entrenar|ir a entrenar|jugar) ${count} veces ${activityNoun} (.+)$`);
const workoutCountBeforeActivity = new RegExp(`^${count} ${activityNoun} (.+)$`);
const workoutCountAfterActivity = new RegExp(`^(.+?) otr[oa]s ${count}(?: (?:entrenamientos?|sesiones?|veces))?$`);
const eachWorkout = new RegExp(`^${count} (?:entrenamientos?|sesiones?|veces) (?:de|para|por) cada (?:un[oa]|actividad|objetivo|meta)(?: (?:durante |para |en )?(${periodText}))?$`);
const stepTerm = new RegExp(`^${count} dias (?:de|con) (?:al menos )?([0-9.]{3,7}) pasos$`);
const periodSuffix = new RegExp(` (?:durante |para |en )?(?<period>${periodText})$`);
const periodPrefix = new RegExp(`^(?:(?:en|durante|para) )?(?<period>${periodText})(?:, *| )(?<body>.+)$`);
const goalPartSeparator = /[,;] *(?:y +)?| +y +(?!uno\b)/;
const singleCount = new RegExp(`^${count}$`);
const workoutUnit = '(?:entrenamientos?|sesiones?|visitas?|veces)';
const workoutFrequency = new RegExp(`\\b${count} ${workoutUnit}\\b`);
const prospectiveWorkout = /^(?:hacer|completar|realizar|alcanzar|asistir|ir|entrenar|correr|trotar|nadar|caminar|salir a|sumar|llegar a)\b/;

const classifyActivity = (text: string | undefined) =>
  classifyGoalActivity(text?.replace(/^(?:(?:ir|jugar) al|salir a) /, ''));

function requestHead(text: string) {
  const personal = personalGoal.test(text);
  const statement = text.replace(personalGoal, '');
  const prefix = statement.match(periodPrefix)?.groups;
  const usePrefix = prefix && (personal || desire.test(prefix.body) || creationVerb.test(prefix.body));
  const content = usePrefix ? prefix.body : statement;
  const wants = desire.test(content);
  const afterDesire = content.replace(desire, '');
  if (wants && personalCreation.test(afterDesire)) {
    return { body: afterDesire.replace(personalCreation, ''), personal: true, wants,
      creates: true, sharedPrefix: usePrefix ? prefix.period : undefined };
  }
  const creates = creationVerb.test(afterDesire);
  return { body: afterDesire.replace(creationVerb, ''), personal, wants, creates, sharedPrefix: usePrefix ? prefix.period : undefined };
}

const cleanUserText = (text: string) => normalize(text)
  .replace(/(?: y guardarlo en calori|\. quiero guardarlo en calori(?: para que puedas hacer seguimiento de mi progreso)?)$/, '')
  .replace(/ (?:comenzando|empezando) hoy$/, '');

export function isGoalCreationRequest(text: string) {
  const normalized = cleanUserText(text);
  if (nonCommittingRange.test(normalized)) return false;
  const { body, personal, creates, wants, sharedPrefix } = requestHead(normalized);
  return personal || ((creates || wants) && goalObject.test(body))
    || (wants && !creates && prospectiveWorkout.test(body) && workoutFrequency.test(body)
      && (sharedPrefix !== undefined || periodSuffix.test(body)));
}

function period(value: string, today: string): Period | undefined {
  const relative = value.match(new RegExp(`^(?:los )?proximos ${count} dias$`));
  if (relative) {
    const days = asCount(relative[1]);
    if (days < 1 || days > 31) return;
    return { startDate: today, endDate: coachDates(today, 1, -(days - 1))[0] };
  }
  if (value === 'esta semana') return goalPresetRange('week', today);
  if (monthDeadlinePattern.test(value)) return { startDate: today, endDate: goalPresetRange('month', today).endDate };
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

type GoalTerm = { type?: 'workout_sessions' | 'step_days'; target?: number; stepThreshold?: number | null;
  activity?: WorkoutGoalActivity; periodText?: string };

function parseGoalTerm(text: string, allowPartial = true, workoutUnits = false): GoalTerm | undefined {
  const prefix = text.match(periodPrefix)?.groups;
  if (prefix) text = prefix.body;
  const suffix = text.match(periodSuffix);
  const term = (suffix ? text.slice(0, suffix.index) : text).replace(/ en total$/, '');
  const trailing = suffix?.groups?.period;
  if (prefix && trailing && prefix.period !== trailing) return;
  const requestedPeriod = prefix?.period ?? trailing;
  const step = term.match(stepTerm);
  if (step) {
    const threshold = /^(?:\d+|\d{1,3}(?:\.\d{3})+)$/.test(step[2]) ? Number(step[2].replace(/\./g, '')) : NaN;
    return { type: 'step_days', target: asCount(step[1]), stepThreshold: threshold, periodText: requestedPeriod };
  }
  const verb = term.match(activityVerb);
  if (verb) {
    const activity = classifyActivity(verb[1]);
    if (activity) return { type: 'workout_sessions', target: asCount(verb[2]), stepThreshold: null, activity, periodText: requestedPeriod };
  }
  const quantityFirst = workoutUnits ? term.replace(/^otr[oa]s /, '') : term;
  const workout = quantityFirst.match(workoutTerm) ?? term.match(activityAfterVerb) ?? (workoutUnits ? quantityFirst.match(workoutCountBeforeActivity) : null);
  const named = (workoutUnits ? term.match(workoutCountAfterActivity) : null) ?? term.match(activityFirst);
  if (workout || named) {
    const target = workout ? workout[1] : named![2];
    const label = workout ? workout[2] : named![1];
    const activity = classifyActivity(label);
    if (label && label !== 'entrenamiento' && !activity) return;
    return { type: 'workout_sessions', target: asCount(target), stepThreshold: null,
      ...(activity ? { activity } : {}), periodText: requestedPeriod };
  }
  if (!allowPartial) return;
  const activity = classifyActivity(term);
  if (activity) return { type: 'workout_sessions', stepThreshold: null, activity, periodText: requestedPeriod };
  if (/^(?:entrenar|entrenamiento)s?$/.test(term)) return { type: 'workout_sessions', stepThreshold: null, periodText: requestedPeriod };
  if (term === 'pasos') return { type: 'step_days', periodText: requestedPeriod };
  const threshold = term.match(/^(?:al menos )?(\d+|\d{1,3}(?:\.\d{3})+) pasos$/);
  if (threshold) return { type: 'step_days', stepThreshold: Number(threshold[1].replace(/\./g, '')), periodText: requestedPeriod };
  const days = term.match(new RegExp(`^${count} dias$`));
  if (days) return { type: 'step_days', target: asCount(days[1]), periodText: requestedPeriod };
}

// An explicit list may share a trailing period. A list with individual
// periods must name every period, so an ambiguous term cannot inherit one.
function explicitGoalTerms(text: string): GoalTerm[] | undefined {
  if (nonCommittingRange.test(text)) return;
  const { personal, wants, creates, sharedPrefix, body } = requestHead(text);
  if (!personal && !wants && !(creates && goalObject.test(body))) return;
  if (!personal && !sharedPrefix && (request.test(text) || unclearRangeRequest.test(text))) return;
  const header = body.match(singleHeader);
  const batch = body.match(batchHeader);
  const declared = batch ? asCount(batch[1]) : undefined;
  if (declared !== undefined && (declared < 2 || declared > 8)) return [];
  if (batch && !batch[2]) return Array.from({ length: declared! }, () => ({ periodText: sharedPrefix }));
  if (header && !header[1]) return [{ periodText: sharedPrefix }];
  const requestBody = (batch?.[2] ?? header?.[1] ?? body).trim();
  const withoutLead = (part: string) => part
    .replace(enumeration, '').replace(desire, '')
    .replace(/^(?:tambien |ademas )?/, '').replace(/^(?:hacer|completar|realizar|alcanzar|sumar) /, '')
    .trim();
  const allowsPartial = !!header || !!batch || personal || !!sharedPrefix;
  const single = parseGoalTerm(withoutLead(requestBody), allowsPartial);
  const parts = single && !batch ? [requestBody] : requestBody.split(goalPartSeparator);
  const distributive = parts.length > 1 ? parts.at(-1)?.match(eachWorkout) : null;
  const terms: (GoalTerm | undefined)[] = [];
  for (const part of distributive ? parts.slice(0, -1) : parts) {
    const prior = terms.at(-1);
    terms.push(parseGoalTerm(withoutLead(part), allowsPartial || parts.length > 1, prior?.type === 'workout_sessions'));
  }
  const containsSelection = !!header || !!batch || personal || terms.some(Boolean);
  if (terms.length > 8 || (declared !== undefined && declared !== terms.length) || terms.some(term => !term))
    return containsSelection ? [] : undefined;
  const parsed = terms as GoalTerm[];
  if (distributive) {
    if (parsed.length < 2 || parsed.some(term => term.type !== 'workout_sessions' || !term.activity || term.target != null ||
      (distributive[2] && term.periodText && term.periodText !== distributive[2]))) return [];
    for (const term of parsed) {
      term.target = asCount(distributive[1]);
      term.periodText ??= distributive[2];
    }
  }
  if (sharedPrefix) {
    if (parsed.some(term => term.periodText && term.periodText !== sharedPrefix)) return [];
    return parsed.map(term => ({ ...term, periodText: sharedPrefix }));
  }
  const shared = parsed.at(-1)?.periodText;
  if (shared && parsed.slice(0, -1).every(term => !term.periodText)) {
    return parsed.map(term => ({ ...term, periodText: shared }));
  }
  return parsed;
}

const goalIncomplete = (term: GoalTerm) =>
  !term.type || term.target == null || !term.periodText || (term.type === 'step_days' && term.stepThreshold == null);

const validTarget = (target: number | undefined) => target != null && target >= 1 && target <= 31;

function completeGoalTerm(term: GoalTerm, text: string): GoalTerm | undefined {
  if (nonCommittingRange.test(text)) return;
  const number = term.type && !validTarget(term.target) ? text.match(singleCount) : undefined;
  const fragment = parseGoalTerm(text) ?? (number ? { target: asCount(number[1]) } : undefined);
  if (!fragment) return;
  if (
    (term.type && fragment.type && term.type !== fragment.type) ||
    (term.activity && fragment.activity && term.activity !== fragment.activity) ||
    (validTarget(term.target) && fragment.target != null && term.target !== fragment.target) ||
    (term.stepThreshold != null && fragment.stepThreshold != null && term.stepThreshold !== fragment.stepThreshold) ||
    (term.periodText && fragment.periodText && term.periodText !== fragment.periodText)
  ) return;
  return { ...term, ...fragment, periodText: fragment.periodText ?? term.periodText };
}

function missingFields(terms: GoalTerm[]) {
  if (terms.length > 1) {
    const missing = terms.findIndex(goalIncomplete);
    const { activity, type, target, periodText, stepThreshold } = terms[missing];
    const fields = [!type && 'el tipo', target == null && 'la cantidad',
      type === 'step_days' && stepThreshold == null && 'el mínimo diario de pasos', !periodText && 'el período'].filter(Boolean);
    return `Indicame ${fields.join(' y ')} del objetivo ${activity ? `de ${WORKOUT_GOAL_ACTIVITIES[activity].toLocaleLowerCase('es-AR')}` : missing + 1}. Todavía no se guardó ningún objetivo.`;
  }
  const { activity, type, target, periodText, stepThreshold } = terms[0];
  const fields = [!type && 'el tipo de objetivo', target == null && (type === 'step_days' ? 'la cantidad de días' : 'la meta'),
    type === 'step_days' && stepThreshold == null && 'el mínimo diario de pasos', !periodText && 'el período'].filter(Boolean);
  const requests = fields.length === 3 ? `${fields.slice(0, 2).join(', ')} y ${fields[2]}` : fields.join(' y ');
  if (target != null && !periodText && type === 'workout_sessions' && activity)
    return `Conservo tu meta de ${target} sesiones de ${WORKOUT_GOAL_ACTIVITIES[activity].toLocaleLowerCase('es-AR')}. ¿Qué período o fechas querés usar? Todavía no se guardó ningún objetivo.`;
  return `Indicame ${requests} para preparar el objetivo. No se guardó ningún cambio.`;
}

function resolveExplicitTerms(terms: GoalTerm[], today: string): WorkoutGoalConversation {
  if (!terms.length) return { reply: 'No pude verificar todas las actividades y períodos de esta solicitud. Indicame la cantidad, la actividad registrada que querés seguir y el período de cada objetivo. Todavía no se guardó ningún objetivo.' };
  if (terms.some(term => term.target != null && !validTarget(term.target)))
    return { reply: 'La meta debe estar entre 1 y 31. ¿Qué cantidad querés usar? Todavía no se guardó ningún objetivo.' };
  if (terms.some(goalIncomplete)) return { reply: missingFields(terms) };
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

function goalRequestScope(messages: Message[]) {
  let scope: { statement: string; clarifications: string[] } | undefined;
  for (const message of messages) {
    if (message.role !== 'user') continue;
    const text = cleanUserText(message.text);
    if (isGoalCreationRequest(message.text)) {
      scope = { statement: text, clarifications: [] };
    } else if (scope && (clarifyPeriod.test(text) ||
      (!nonCommittingRange.test(text) && (singleCount.test(text) || parseGoalTerm(text))))) {
      scope.clarifications.push(text);
    } else {
      scope = undefined;
    }
  }
  return scope;
}

export function goalCreationInProgress(messages: Message[]) {
  return goalRequestScope(messages) !== undefined;
}

const semanticTarget = new RegExp(`^(?:otr[oa]s )?${count} (sesiones?(?: de entrenamiento)?|entrenamientos?|visitas?|veces|dias|jornadas?)$`);
const semanticOtherCount = new RegExp(`^otr[oa]s ${count}$`);
const semanticThreshold = /^(?:al menos )?(\d+|\d{1,3}(?:\.\d{3})+) pasos$/;
const semanticPeriods = new RegExp(`\\b${periodText}\\b`, 'g');
const genericWorkout = /^(?:entrenamientos?|entrenar|actividad fisica)$/;
// These words can link fields but are never themselves evidence of a value.
// Every other word must belong to a linked and verified field.
const semanticConnectors = new Set(('a al agregar agendar ahora alcanzar anotame anotar asi calori cargar como completar ' +
  'con conseguir consista consiste crear cumplir de del definir dentro deseo durante el en es establecer este ' +
  'fecha fijar fin gustaria hacer iniciar ir la las llegar llevar lo los me meta personal mi nuevo nueva objetivo otra otro otras otros ' +
  'para pensado plantear poner por prefiero pretendo primer primera proposito propuesta proponer propongo pueda puedo ' +
  'que quiero realizar registrar salir sea segundo segunda sesion sesiones debo deportiva deportivo sobre sumar tambien tengo ' +
  'terminar total transcurso un una uno usar visitar voy y').split(' '));

function literalField(value: unknown) {
  return typeof value === 'string' && value.length <= 1500 ? normalize(value) : '';
}

function evidenceObject(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

// Erase one complete literal. Reattachment by token boundaries would allow
// borrowing a short quote from elsewhere in the clause.
function consumeLiteral(text: string, field: string) {
  if (!field) return;
  const escaped = field.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(`(?<!\\w)${escaped}(?!\\w)`, 'g');
  const occurrences = [...text.matchAll(pattern)];
  if (occurrences.length === 1) return text.replace(pattern, ' ');
}

function validSemanticPeriod(candidate: CoachGoalValues, evidence: string, local: string[],
  extra: (string | undefined)[], clarified: string | undefined, today: string) {
  const supported = clarified ? [clarified] : [...local, ...extra.filter((value): value is string => value !== undefined)];
  if (!supported.includes(evidence)) return false;
  return supported.every(item => {
    const dates = period(item, today);
    return dates?.startDate === candidate.startDate && dates.endDate === candidate.endDate;
  });
}

function goalFragments(texts: string[]) {
  return texts.flatMap(text => {
    if (clarifyPeriod.test(text)) return [];
    const number = text.match(singleCount);
    const term = parseGoalTerm(text) ?? (number ? { target: asCount(number[1]) } : undefined);
    return term ? [{ text, term }] : [];
  });
}

function consumeEvidence(text: string | undefined, field: string, external: string[]) {
  if (text === undefined) return;
  return consumeLiteral(text, field) ?? (external.some(fragment => consumeLiteral(fragment, field) !== undefined) ? text : undefined);
}

/** A candidate must quote a complete, distinct user clause. Each field then
 * has to consume its own evidence, leaving only grammatical connectors. */
export function verifySemanticGoalCandidates(messages: Message[], today: string, candidateList: unknown): WorkoutGoalConversation | undefined {
  if (!isGoalDate(today) || !Array.isArray(candidateList) || candidateList.length < 1 || candidateList.length > 8) return;
  const scope = goalRequestScope(messages);
  if (!scope) return;
  const head = requestHead(scope.statement);
  const batch = head.body.match(batchHeader);
  const body = batch ? batch[2] : head.body;
  const clauses = body.split(goalPartSeparator).filter(part => part && part !== 'por favor');
  if (clauses.length !== candidateList.length || (batch && asCount(batch[1]) !== candidateList.length)) return;
  const firstWithLead = scope.statement.endsWith(body) && body.startsWith(clauses[0])
    ? scope.statement.slice(0, scope.statement.length - body.length + clauses[0].length) : undefined;
  const clausePeriods = clauses.map(clause => [...new Set(clause.match(semanticPeriods) ?? [])]);
  const finalPeriods = clausePeriods.at(-1) ?? [];
  const shared = head.sharedPrefix ?? (finalPeriods.length === 1 && clausePeriods.slice(0, -1).every(items => !items.length) ? finalPeriods[0] : undefined);
  const clarifications = clauses.length === 1 ? scope.clarifications : [];
  const clarified = clarifications.findLast(text => clarifyPeriod.test(text))?.match(clarifyPeriod)?.[1];
  const fragments = goalFragments(clarifications);
  const external = fragments.map(fragment => fragment.text);
  const used = new Set<number>();
  const values: CoachGoalValues[] = [];
  for (const item of candidateList) {
    const raw = evidenceObject(item);
    const candidate = parseGoalValues(raw);
    if (!candidate || (raw.operation != null && raw.operation !== 'accept') || !isGoalStartAllowed(candidate, today)) return;
    const evidence = evidenceObject(raw.evidence);
    const quotedClause = literalField(evidence.clause);
    const quotedTarget = literalField(evidence.target);
    const quotedActivity = literalField(evidence.activity);
    const quotedPeriod = literalField(evidence.period).replace(/^(?:durante|para|en) /, '');
    const quotedThreshold = literalField(evidence.stepThreshold);
    const matching = clauses.map((clause, index) => ({ clause, index }))
      .filter(({ clause, index }) => clause === quotedClause || (index === 0 && firstWithLead === quotedClause)
        || (clauses.length === 1 && scope.statement === quotedClause));
    if (matching.length !== 1) return;
    const { clause, index } = matching[0];
    if (used.has(index) || !validSemanticPeriod(candidate, quotedPeriod, clausePeriods[index],
      [shared, ...fragments.map(({ term }) => term.periodText)], clarified, today)) return;
    if (fragments.some(({ term }) => (term.type && term.type !== candidate.type) ||
      (term.activity && term.activity !== candidate.activity) || (term.target != null && term.target !== candidate.target) ||
      (term.stepThreshold != null && term.stepThreshold !== candidate.stepThreshold))) return;
    let remaining: string | undefined = clause;
    for (const localPeriod of clausePeriods[index]) {
      remaining = remaining && consumeLiteral(remaining, localPeriod);
    }
    const target = quotedTarget.match(semanticTarget);
    const inherited = candidate.type === 'workout_sessions' && index > 0 && workoutFrequency.test(clauses[index - 1]);
    const number = (external.includes(quotedTarget) && quotedTarget.match(singleCount))
      || (inherited && quotedTarget.match(semanticOtherCount));
    if (target ? asCount(target[1]) !== candidate.target || /^(?:dias|jornadas?)$/.test(target[2]) !== (candidate.type === 'step_days')
      : !number || asCount(number[1]) !== candidate.target) return;
    remaining = consumeEvidence(remaining, quotedTarget, external);
    if (candidate.type === 'workout_sessions') {
      const namedTarget = !!target && /^(?:entrenamientos?|sesiones? de entrenamiento)$/.test(target[2]);
      if (quotedThreshold || (candidate.activity ? classifyActivity(quotedActivity) !== candidate.activity
        : !(quotedActivity ? genericWorkout.test(quotedActivity) : namedTarget))) return;
      if (quotedActivity) remaining = consumeEvidence(remaining, quotedActivity, external);
    } else {
      const threshold = quotedThreshold.match(semanticThreshold);
      if (!threshold || Number(threshold[1].replace(/\./g, '')) !== candidate.stepThreshold || (quotedActivity && quotedActivity !== 'pasos')) return;
      remaining = consumeEvidence(remaining, quotedThreshold, external);
    }
    if (remaining === undefined || remaining.split(/[\s.,;:¿?¡!]+/).some(word => word && !semanticConnectors.has(word))) return;
    used.add(index);
    values.push(candidate);
  }
  if (new Set(values.map(goal => JSON.stringify(goal))).size !== values.length) return;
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
    const text = cleanUserText(message.text);
    const terms = explicitGoalTerms(text);
    if (terms) {
      draft = undefined;
      explicitTerms = terms;
      continue;
    }
    if (explicitTerms) {
      const correction = text.match(clarifyPeriod);
      const allSharePeriod = new Set(explicitTerms.map(term => term.periodText)).size === 1;
      const missingPeriods = explicitTerms.filter(term => !term.periodText).length;
      if (correction && (allSharePeriod || missingPeriods === 1)) {
        explicitTerms = explicitTerms.map(term => allSharePeriod || !term.periodText ? { ...term, periodText: correction[1] } : term);
        continue;
      }
      if (saveReference.test(text) || noOtherGoals.test(text)) continue;
      const pending = explicitTerms.map((term, index) => ({ term, index }))
        .filter(({ term }) => goalIncomplete(term) || !validTarget(term.target));
      if (pending.length && affirmativeOnly.test(message.text.normalize('NFC').trim())) continue;
      const matches = pending.flatMap(({ term, index }) => {
        const completion = completeGoalTerm(term, text);
        return completion ? [{ index, completion }] : [];
      });
      if (matches.length === 1) {
        explicitTerms[matches[0].index] = matches[0].completion;
        continue;
      }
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
