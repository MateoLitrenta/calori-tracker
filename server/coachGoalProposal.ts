import { coachDates } from '../src/utils/coachDates.ts';
import { isGoalDate, parseGoalValues, promisesGoalConfirmation, WORKOUT_GOAL_ACTIVITIES, type CoachGoal,
  type CoachGoalProposal, type CoachGoalValues } from '../src/utils/coachGoals.ts';
import { normalizeGoalSuggestion } from './coachGoals.ts';
import { goalCreationInProgress, stripAffirmation, verifySemanticGoalCandidates, workoutGoalConversation, type WorkoutGoalConversation } from './coachGoalConversation.ts';

const normalized = (text: string) => text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();
const words: Record<string, number> = { un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10 };
const number = '(\\d{1,2}|un|uno|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez)';
// Whole-message allowlist, not keyword extraction. Extra dates, negations,
// conditions, quotes, alternatives or restrictions prevent this fallback.
const workoutRequest = new RegExp(`^quiero (?:establecer|crear|definir|fijar) un objetivo de ${number} (?:sesiones de entrenamiento|entrenamientos) (?:durante|para) (?:los )?proximos ${number} dias(?: (?:comenzando|empezando) hoy)?(?: y guardarlo en calori|\\. quiero guardarlo en calori(?: para que puedas hacer seguimiento de mi progreso)?)?\\.?$`);
export function explicitWorkoutGoal(text: string, today: string): CoachGoalValues | undefined {
  if (!isGoalDate(today)) return;
  const match = normalized(stripAffirmation(text)).match(workoutRequest);
  if (!match) return;
  const target = words[match[1]] ?? Number(match[1]), days = words[match[2]] ?? Number(match[2]);
  if (!Number.isSafeInteger(days) || days < 1 || days > 31) return;
  return parseGoalValues({ type: 'workout_sessions', target, startDate: today,
    endDate: coachDates(today, 1, -(days - 1))[0], stepThreshold: null });
}

function isNonCommittingRequest(text: string) {
  return /["“”«»]|\b(?:no|nunca|tampoco|o|tal vez|quizas|si)\b|\bsin (?:guardar|registrar|aceptar)\b/.test(text)
    || /^(?:¿\s*)?(?:si\b|supongamos\b|imagina\b|imaginemos\b|hipoteticamente\b|que pasaria\b|y si\b|como\b|cuantos\b|cuantas\b|cuales\b|que objetivos tengo\b|quiero (?:ver|consultar|saber)\b)/.test(text);
}

const cancelWorkoutRequest = /^quiero cancelar mi objetivo de entrenamiento confirmado\.?$/;

type GoalMessage = { role: string; text: string };
type GoalScopeRequest = { mode: 'new' | 'update'; messages: GoalMessage[] };
const explicitNew = /\b(?:(?:nuev[oa]s?|otr[oa]s?) (?:objetivos?|metas?)|(?:objetivos?|metas?) (?:nuev[oa]s?|adicional(?:es)?))\b/;
const updateLead = /^(?:(?:quiero|necesito|prefiero) )?(?:cambiar?|modificar?|actualizar?|ajustar?) (?:mi|el|la|ese|esa) (?:objetivo|meta)\b/;
const scopeClarification = 'Ya hay un objetivo activo para esa actividad y período con otra cantidad. ¿Querés crear uno nuevo o modificar el existente?';

export function goalScopeRequest(messages: GoalMessage[], today: string): GoalScopeRequest | undefined {
  const last = messages.at(-1);
  if (last?.role !== 'user') return;
  const text = normalized(stripAffirmation(last.text)).replace(/[.!]+$/, '');
  if (isNonCommittingRequest(text)) return;
  const choice = /^(?:(?:quiero|prefiero) )?(?:(crear?|agregar?) (?:uno nuevo|una nueva)|(modificar?|cambiar?|ajustar?|actualizar?) (?:el|la) (?:(?:objetivo|meta) )?existente)$/.exec(text);
  const previous = messages.at(-2);
  // The bot turn identifies the clarification only. Goal evidence comes
  // from the user, and the account's active goals are read again.
  if (choice && previous?.role === 'bot' && previous.text === scopeClarification) {
    const prior = messages.slice(0, -2);
    if (goalCreationInProgress(prior) || workoutGoalConversation(prior, today)) {
      return { mode: choice[1] ? 'new' : 'update', messages: prior };
    }
  }
  const lead = text.match(updateLead);
  if (!lead) return;
  const details = /^(?: de (.+?))? a (.+)$/.exec(text.slice(lead[0].length));
  const request = details ? `Quiero ${details[1] ? details[1] + ' ' : ''}${details[2]}` : '';
  return { mode: 'update', messages: request ? [{ role: 'user', text: request }] : [] };
}

export function resolveCoachGoalProposal(input: { text: string; messages?: { role: string; text: string }[]; today: string; reply: string; suggestion: unknown;
  conversation?: WorkoutGoalConversation;
  creationRequest?: boolean; semanticCandidates?: unknown; scopeRequest?: GoalScopeRequest;
  availability: 'available' | 'disabled' | 'unavailable'; goals: CoachGoal[]; goalsTruncated?: boolean }):
  { reply: string; goalProposal?: CoachGoalProposal; goalProposals?: CoachGoalProposal[] } {
  const text = normalized(stripAffirmation(input.text));
  // Only the current complete command can identify a cancellation. Neither
  // earlier conversation nor a model-supplied ID can choose the saved goal.
  if (cancelWorkoutRequest.test(text)) {
    if (input.availability === 'disabled') return { reply: 'Los objetivos persistentes no están habilitados. No preparé una propuesta para cancelar; todavía no se guardó ningún cambio.' };
    if (input.availability === 'unavailable') return { reply: 'No pude consultar tus objetivos. Intentá nuevamente cuando estén disponibles; todavía no se guardó ningún cambio.' };
    if (input.goalsTruncated) return { reply: 'No pude verificar todos tus objetivos. Abrí «Mis objetivos» y elegí cuál querés cancelar; todavía no se guardó ningún cambio.' };
    const active = input.goals.filter(goal => goal.status === 'active');
    if (active.length > 1) return { reply: 'Hay más de un objetivo activo. Abrí «Mis objetivos» y elegí cuál querés cancelar; todavía no se guardó ningún cambio.' };
    if (active.length !== 1 || active[0].type !== 'workout_sessions' || active[0].activity) return { reply: 'No encontré un único objetivo general de entrenamiento activo para cancelar. Revisá «Mis objetivos»; todavía no se guardó ningún cambio.' };
    const goalProposal = normalizeGoalSuggestion({ operation: 'cancel', id: active[0].id }, input.today, input.goals)!;
    return { goalProposal, reply: `Preparé la propuesta para cancelar tu objetivo de ${goalProposal.target} sesiones de entrenamiento del ${goalProposal.startDate} al ${goalProposal.endDate}. Revisala y confirmala con el botón; todavía no se guardó ningún cambio.` };
  }
  const history = input.messages ?? [{ role: 'user', text: input.text }];
  const scopeRequest = input.scopeRequest ?? goalScopeRequest(history, input.today);
  const messages = scopeRequest?.messages ?? history;
  const deterministic = input.conversation ?? workoutGoalConversation(messages, input.today);
  if (deterministic || input.creationRequest || scopeRequest) {
    if (input.availability === 'disabled') return { reply: 'Los objetivos persistentes no están habilitados. No preparé una propuesta para guardar; podemos seguir conversando sobre un plan.' };
    if (input.availability === 'unavailable') return { reply: 'No pude consultar tus objetivos y no preparé una propuesta para guardar. Intentá nuevamente cuando estén disponibles.' };
    const semantic = deterministic?.values || deterministic?.valuesList || input.semanticCandidates === undefined
      ? undefined : verifySemanticGoalCandidates(messages, input.today, input.semanticCandidates);
    const conversation = semantic ?? deterministic;
    if (conversation?.reply) return { reply: conversation.reply };
    const goals = conversation?.valuesList ?? (conversation?.values ? [conversation.values] : []);
    const matchesScope = (values: CoachGoalValues) => input.goals.filter(goal => goal.status === 'active'
      && goal.type === values.type && goal.activity === values.activity
      && goal.startDate === values.startDate && goal.endDate === values.endDate);
    const sameTarget = (goal: CoachGoal, values: CoachGoalValues) => goal.target === values.target && goal.stepThreshold === values.stepThreshold;
    if (scopeRequest?.mode === 'update') {
      if (!goals.length) return { reply: '¿Qué actividad, período y nueva cantidad querés usar para modificar el objetivo?' };
      if (goals.length !== 1 || input.goalsTruncated) return { reply: 'Indicame qué objetivo querés modificar o elegilo en «Mis objetivos».' };
      const [values] = goals;
      const matching = matchesScope(values);
      if (matching.length !== 1) return { reply: 'No pude identificar un único objetivo activo para esa actividad y período. Elegilo en «Mis objetivos».' };
      if (sameTarget(matching[0], values)) return { reply: 'Ese objetivo ya tiene la cantidad que pediste. No hay cambios para confirmar.' };
      const goalProposal = normalizeGoalSuggestion({ ...values, id: matching[0].id, operation: 'update' }, input.today, input.goals);
      if (goalProposal) return { goalProposal, reply: 'Preparé el cambio al objetivo existente. Revisá la nueva cantidad y confirmá la modificación.' };
      return { reply: 'No pude preparar el cambio. Revisá el objetivo en «Mis objetivos».' };
    }
    const newGoals = goals.filter(values => !matchesScope(values).some(goal => sameTarget(goal, values)));
    if (scopeRequest?.mode !== 'new' && !explicitNew.test(text)) {
      if (newGoals.length && input.goalsTruncated) return { reply: 'No pude verificar todos tus objetivos activos. Indicame si querés crear uno nuevo o elegí el que querés modificar en «Mis objetivos».' };
      if (newGoals.some(values => matchesScope(values).length)) {
        return { reply: scopeClarification };
      }
    }
    const duplicates = goals.length - newGoals.length;
    if (duplicates && !newGoals.length) return { reply: 'Ya tenés esos objetivos en «Mis objetivos». No quedaron propuestas nuevas para confirmar.' };
    const existing = duplicates ? (duplicates === 1 ? 'Una de las metas ya está en «Mis objetivos». ' : 'Algunas metas ya están en «Mis objetivos». ') : '';
    const proposals = newGoals.map(values => normalizeGoalSuggestion({ ...values, operation: 'accept' }, input.today, input.goals));
    if (proposals.length && proposals.every(proposal => proposal !== undefined)) {
      if (proposals.length > 1) return { goalProposals: proposals, reply: `${existing}Preparé ${proposals.length} objetivos independientes. Revisá la actividad, la meta y el período de cada uno. Confirmalos por separado; todavía no se guardó ningún objetivo.` };
      const goalProposal = proposals[0];
      const label = goalProposal.type === 'step_days'
        ? `${goalProposal.target} días con al menos ${goalProposal.stepThreshold} pasos`
        : `${goalProposal.target} sesiones de ${goalProposal.activity ? WORKOUT_GOAL_ACTIVITIES[goalProposal.activity].toLocaleLowerCase('es-AR') : 'entrenamiento'}`;
      const scope = goalProposal.type === 'step_days' ? '' : goalProposal.activity
        ? ' Cuenta únicamente los registros de esa actividad.' : ' Cuenta todos los entrenamientos registrados.';
      return { goalProposal, reply: `${existing}Preparé una propuesta de ${label} del ${goalProposal.startDate} al ${goalProposal.endDate}.${scope} Revisala y aceptala con el botón; todavía no está guardada.` };
    }
    return { reply: 'No pude verificar una propuesta con esos datos. ¿Podés indicar la actividad, cuántas sesiones o días querés registrar y para qué período?' };
  }
  const reply = normalized(input.reply);
  const blocked = isNonCommittingRequest(text);
  const unsupportedRecurrence = !blocked && /\b(?:(?:por|a la|cada) semana|semanales?)\b/.test(text);
  const explicit = blocked ? undefined : explicitWorkoutGoal(input.text, input.today);
  const mentionsGoal = /\bobjetivos?\b/.test(text);
  const goalCommand = !blocked && mentionsGoal && /\b(?:quiero|necesito|establece|crea|define|fija|guarda|guardar|cancela|cancelar|modifica|modificar)\b/.test(text);
  const invalidDates = (text.match(/\b\d{4}-\d{2}-\d{2}\b/g) ?? []).some(date => !isGoalDate(date));
  const invalidExactRequest = workoutRequest.test(text) && !explicit;
  const writeClaim = /\b(?:guarde|registre|acepte|cancele|modifique|actualice)\b/.test(reply)
    || (/(?:\bobjetivos?\b.{0,60}\b(?:guardad[oa]|aceptad[oa]|registrad[oa]|cancelad[oa]|modificad[oa]|actualizad[oa])\b|\b(?:guardad[oa]|aceptad[oa]|registrad[oa]|cancelad[oa]|modificad[oa]|actualizad[oa])\b.{0,60}\bobjetivos?\b)/.test(reply)
      && (goalCommand || input.suggestion != null || input.goals.length === 0));
  const confirmationPromise = promisesGoalConfirmation(input.reply)
    || /\bobjetivos?\b/.test(reply) && /confirm|\b(?:propuesta|propon(?:go|emos)|listo para guardar)\b/.test(reply);
  const suggestion = !blocked && !invalidDates && !invalidExactRequest && input.availability === 'available'
    ? normalizeGoalSuggestion(input.suggestion, input.today, input.goals) : undefined;
  const modelProposal = suggestion?.operation === 'cancel' && /\bcancel(?:a|ar|ame)\b/.test(text) ? suggestion : undefined;
  const goalProposal = input.availability === 'available' && explicit
    ? normalizeGoalSuggestion({ ...explicit, operation: 'accept' }, input.today, input.goals)
    : modelProposal;
  if (goalProposal) {
    // Bind the reply to the user's exact values, even when Gemini disagrees.
    return { goalProposal, reply: explicit
      ? `Preparé una propuesta de ${goalProposal.target} sesiones de entrenamiento del ${goalProposal.startDate} al ${goalProposal.endDate}. Revisala y aceptala con el botón; todavía no está guardada.`
      : 'Preparé una propuesta de objetivo para que la revises y confirmes con el botón. Todavía no se guardó ningún cambio.' };
  }
  if (goalCommand || explicit || unsupportedRecurrence || input.suggestion != null || writeClaim || confirmationPromise) {
    if (input.availability === 'disabled') return { reply: 'Los objetivos persistentes no están habilitados. No preparé una propuesta para guardar; podemos seguir conversando sobre un plan.' };
    if (input.availability === 'unavailable') return { reply: 'No pude consultar tus objetivos y no preparé una propuesta para guardar. Intentá nuevamente cuando estén disponibles.' };
    if (blocked) return { reply: 'Podemos hablar de tus objetivos sin guardarlos. No preparé una propuesta de confirmación.' };
    if (unsupportedRecurrence) return { reply: 'Calori guarda un total por período y todavía no admite recurrencias semanales. Elegí una meta para los próximos 7 días, o un total mensual sin exigir una frecuencia cada semana. Indicame la cantidad y el período; todavía no se guardó ningún objetivo.' };
    return { reply: 'No pude preparar una propuesta confirmable. Indicame el tipo de objetivo, la meta y el período o las fechas que querés seguir. No se guardó ningún cambio.' };
  }
  return { reply: input.reply };
}
