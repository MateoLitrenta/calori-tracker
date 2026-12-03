import { coachDates } from '../src/utils/coachDates.ts';
import { isGoalDate, parseGoalValues, promisesGoalConfirmation, type CoachGoal,
  type CoachGoalProposal, type CoachGoalValues, type WorkoutGoalActivity } from '../src/utils/coachGoals.ts';
import { goalPresentation } from '../src/i18n/goalPresentation.ts';
import { formatNumber, interpolate, languageTags, translatePlural, type Language } from '../src/i18n/language.ts';
import { normalizeGoalSuggestion } from './coachGoals.ts';
import { goalCreationInProgress, goalPeriodClarification, stripAffirmation, verifySemanticGoalCandidates, workoutGoalConversation, type WorkoutGoalConversation } from './coachGoalConversation.ts';
import { issueGoalDecision } from './coachGoalDecision.ts';
import type { CoachGoalDecision } from '../src/utils/coachGoalDecision.ts';
import { goalCopy } from './coachGoalCopy.ts';
import { canonicalEnglishGoalText, foldGoalText as normalized, goalRequestActivity, nonCommittingGoalText } from './coachGoalLanguage.ts';

const words: Record<string, number> = { un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10 };
const number = '(\\d{1,2}|un|uno|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez)';
// Whole-message allowlist, not keyword extraction. Extra dates, negations,
// conditions, quotes, alternatives or restrictions prevent this fallback.
const workoutRequest = new RegExp(`^quiero (?:establecer|crear|definir|fijar) un objetivo de ${number} (?:sesiones de entrenamiento|entrenamientos) (?:durante|para) (?:los )?proximos ${number} dias(?: (?:comenzando|empezando) hoy)?(?: y guardarlo en calori|\\. quiero guardarlo en calori(?: para que puedas hacer seguimiento de mi progreso)?)?\\.?$`);
export function explicitWorkoutGoal(text: string, today: string): CoachGoalValues | undefined {
  if (!isGoalDate(today)) return;
  const match = canonicalEnglishGoalText(normalized(stripAffirmation(text))).match(workoutRequest);
  if (!match) return;
  const target = words[match[1]] ?? Number(match[1]), days = words[match[2]] ?? Number(match[2]);
  if (!Number.isSafeInteger(days) || days < 1 || days > 31) return;
  return parseGoalValues({ type: 'workout_sessions', target, startDate: today,
    endDate: coachDates(today, 1, -(days - 1))[0], stepThreshold: null });
}

function isNonCommittingRequest(text: string) {
  return nonCommittingGoalText(text)
    || /^(?:¿\s*)?(?:si\b|supongamos\b|imagina\b|imaginemos\b|hipoteticamente\b|que pasaria\b|y si\b|como\b|cuantos\b|cuantas\b|cuales\b|que objetivos tengo\b|quiero (?:ver|consultar|saber)\b|how\b|what\b|which\b|why\b|i (?:want|need) to (?:see|review|know|check|learn)\b)/.test(text);
}

const cancelWorkoutRequest = /^quiero cancelar mi objetivo de entrenamiento confirmado\.?$/;
const cancelEnglish = /^(?:(?:i want to|i'd like to|please) )?cancel my (?:(?<activity>.+?) (?:goal|target)|(?:goal|target) for (?<scope>.+))$/;
const cancelSpanish = /^(?:quiero cancelar|cancela|cancelar) mi (?:objetivo|meta) de (.+)$/;

function cancellationRequest(text: string): { activity?: WorkoutGoalActivity } | undefined {
  if (isNonCommittingRequest(text) || /[?¿]/.test(text)) return;
  if (cancelWorkoutRequest.test(text)) return {};
  const request = text.replace(/[.!]+$/, '');
  const english = request.match(cancelEnglish)?.groups;
  const activity = english?.activity ?? english?.scope ?? request.match(cancelSpanish)?.[1];
  if (english && (activity === 'workout' || activity === 'training')) return {};
  const label = activity && goalRequestActivity(activity);
  if (label) return { activity: label };
}

export function isGoalCancellationRequest(text: string) {
  return cancellationRequest(normalized(stripAffirmation(text))) !== undefined;
}

type GoalMessage = { role: string; text: string };
type GoalScopeRequest = { messages: GoalMessage[]; existingWorkout?: { activity: WorkoutGoalActivity; target: number } };
const explicitNew = /\b(?:(?:nuev[oa]s?|otr[oa]s?) (?:objetivos?|metas?)|(?:objetivos?|metas?) (?:nuev[oa]s?|adicional(?:es)?)|(?:new|another|additional) (?:goals?|targets?))\b/;
const updateLead = /^(?:(?:quiero|necesito|prefiero) )?(?:cambiar?|modificar?|actualizar?|ajustar?) (?:mi|el|la|ese|esa) (?:objetivo|meta)\b/;
const updateEnglish = /^(?:(?:i (?:want|need|would like) to|please) )?(?:change|update|adjust|modify|edit) (?:my|the) (?:(?<activity>.+?) (?:goal|target)|(?:goal|target) for (?<scope>.+?)) to (?<details>.+)$/;

function scopedWorkout(activity: WorkoutGoalActivity, target: string | number, period: string): GoalScopeRequest {
  return { messages: [{ role: 'user', text: `Quiero ${target} sesiones de ${goalPresentation.es.activities[activity]} ${period}` }] };
}

function updateWorkout(activityLabel: string | undefined, details: string): GoalScopeRequest | undefined {
  const activity = activityLabel && goalRequestActivity(activityLabel);
  if (!activity) return;
  const amount = canonicalEnglishGoalText(details).match(/^(\d{1,3}) (?:sesiones|entrenamientos|veces)(?: (.+))?$/);
  if (!amount) return;
  const [, target, range] = amount;
  if (!range) return { messages: [], existingWorkout: { activity, target: Number(target) } };
  return scopedWorkout(activity, target, range);
}

function directGoalScopeRequest(message: string): GoalScopeRequest | undefined {
  const text = normalized(stripAffirmation(message)).replace(/[.!]+$/, '');
  if (isNonCommittingRequest(text) || /[?¿]/.test(text)) return;
  const english = text.match(updateEnglish)?.groups;
  if (english) return updateWorkout(english.activity ?? english.scope, english.details) ?? { messages: [] };
  const lead = text.match(updateLead);
  if (!lead) return;
  const details = /^(?: de (.+?))? a (.+)$/.exec(text.slice(lead[0].length));
  const inferred = details && updateWorkout(details[1], details[2]);
  if (inferred?.existingWorkout) return inferred;
  const request = details ? `Quiero ${details[1] ? details[1] + ' ' : ''}${details[2]}` : '';
  return { messages: request ? [{ role: 'user', text: request }] : [] };
}

export function goalScopeRequest(messages: GoalMessage[]): GoalScopeRequest | undefined {
  const last = messages.at(-1);
  if (last?.role !== 'user') return;
  const direct = directGoalScopeRequest(last.text);
  if (direct) return direct;
  const period = goalPeriodClarification(last.text);
  if (!period) return;
  const prior = messages.slice(0, -1).findLast(message => message.role === 'user');
  const pending = prior && directGoalScopeRequest(prior.text)?.existingWorkout;
  if (!pending) return;
  return scopedWorkout(pending.activity, pending.target, period);
}

export function isSeparateGoalRequest(last: GoalMessage, today: string) {
  const messages = [last];
  const explicit = workoutGoalConversation(messages, today);
  const scope = goalScopeRequest(messages);
  return isGoalCancellationRequest(last.text)
    || !!scope?.messages.length || !!scope?.existingWorkout
    || !!explicit?.values || !!explicit?.valuesList || goalCreationInProgress(messages);
}

function proposalLabel(goal: CoachGoalValues, language: Language) {
  const copy = goalCopy[language].proposal;
  const activity = goal.activity ? goalPresentation[language].activities[goal.activity].toLocaleLowerCase(languageTags[language])
    : copy.genericWorkout;
  return goal.type === 'step_days'
    ? translatePlural(language, goal.target, copy.steps, { threshold: formatNumber(language, goal.stepThreshold!, { useGrouping: language === 'en' }) })
    : translatePlural(language, goal.target, copy.workouts, { activity });
}

export function resolveCoachGoalProposal(input: { text: string; messages?: { role: string; text: string }[]; today: string; reply: string; suggestion: unknown;
  conversation?: WorkoutGoalConversation;
  creationRequest?: boolean; semanticCandidates?: unknown; scopeRequest?: GoalScopeRequest;
  decisionContext?: Parameters<typeof issueGoalDecision>[0];
  availability: 'available' | 'disabled' | 'unavailable'; goals: CoachGoal[]; goalsTruncated?: boolean; language?: Language }):
  { reply: string; goalProposal?: CoachGoalProposal; goalProposals?: CoachGoalProposal[]; goalDecision?: CoachGoalDecision } {
  const language = input.language ?? 'es';
  const copy = goalCopy[language].proposal;
  const text = normalized(stripAffirmation(input.text));
  const active = input.goals.filter(goal => goal.status === 'active' && goal.endDate >= input.today);
  // Only the current complete command can identify a cancellation. Neither
  // earlier conversation nor a model-supplied ID can choose the saved goal.
  const cancellation = cancellationRequest(text);
  if (cancellation) {
    if (input.availability === 'disabled') return { reply: copy.cancelDisabled };
    if (input.availability === 'unavailable') return { reply: copy.cancelUnavailable };
    if (input.goalsTruncated) return { reply: copy.cancelTruncated };
    const { activity } = cancellation;
    const matches = activity ? active.filter(goal => goal.type === 'workout_sessions' && goal.activity === activity) : active;
    if (matches.length > 1) return { reply: copy.cancelAmbiguous };
    if (matches.length !== 1 || matches[0].type !== 'workout_sessions' || matches[0].activity !== activity)
      return { reply: activity ? copy.cancelActivityMissing : copy.cancelMissing };
    const goalProposal = normalizeGoalSuggestion({ operation: 'cancel', id: matches[0].id }, input.today, input.goals);
    if (!goalProposal) return { reply: copy.cancelMissing };
    return { goalProposal, reply: interpolate(copy.cancel, { label: proposalLabel(goalProposal, language),
      start: goalProposal.startDate, end: goalProposal.endDate }) };
  }
  const history = input.messages ?? [{ role: 'user', text: input.text }];
  const scopeRequest = input.scopeRequest ?? goalScopeRequest(history);
  const messages = scopeRequest?.messages ?? history;
  const interpreted = input.conversation ?? workoutGoalConversation(messages, input.today, language);
  const exact = interpreted || scopeRequest ? undefined : explicitWorkoutGoal(input.text, input.today);
  const deterministic: WorkoutGoalConversation | undefined = interpreted ?? (exact ? { values: exact } : undefined);
  if (deterministic || input.creationRequest || scopeRequest) {
    if (input.availability === 'disabled') return { reply: copy.disabled };
    if (input.availability === 'unavailable') return { reply: copy.unavailable };
    if (scopeRequest?.existingWorkout) {
      const { activity, target } = scopeRequest.existingWorkout;
      const matching = active.filter(goal => goal.type === 'workout_sessions' && goal.activity === activity);
      if (matching.length !== 1 || input.goalsTruncated) return { reply: copy.updateAmbiguous };
      if (matching[0].target === target) return { reply: copy.updateUnchanged };
      const goalProposal = normalizeGoalSuggestion({ ...matching[0], target, operation: 'update' }, input.today, input.goals);
      return goalProposal ? { goalProposal, reply: copy.updateReady } : { reply: copy.updateFailed };
    }
    const semantic = deterministic?.values || deterministic?.valuesList || input.semanticCandidates === undefined
      ? undefined : verifySemanticGoalCandidates(messages, input.today, input.semanticCandidates);
    const conversation = semantic ?? deterministic;
    if (conversation?.reply) return { reply: conversation.reply };
    const goals = conversation?.valuesList ?? (conversation?.values ? [conversation.values] : []);
    const matchesScope = (values: CoachGoalValues) => active.filter(goal => goal.type === values.type && goal.activity === values.activity
      && goal.startDate === values.startDate && goal.endDate === values.endDate);
    const sameTarget = (goal: CoachGoal, values: CoachGoalValues) => goal.target === values.target && goal.stepThreshold === values.stepThreshold;
    if (scopeRequest) {
      if (!goals.length) return { reply: copy.updateMissing };
      if (goals.length !== 1 || input.goalsTruncated) return { reply: copy.updateAmbiguous };
      const [values] = goals;
      const matching = matchesScope(values);
      if (matching.length !== 1) return { reply: copy.updateUnmatched };
      if (sameTarget(matching[0], values)) return { reply: copy.updateUnchanged };
      const goalProposal = normalizeGoalSuggestion({ ...values, id: matching[0].id, operation: 'update' }, input.today, input.goals);
      if (goalProposal) return { goalProposal, reply: copy.updateReady };
      return { reply: copy.updateFailed };
    }
    const newGoals = goals.filter(values => !matchesScope(values).some(goal => sameTarget(goal, values)));
    if (newGoals.length && input.goalsTruncated) return { reply: copy.truncated };
    if (!explicitNew.test(text)) {
      if (newGoals.some(values => matchesScope(values).length)) {
        const goalDecision = issueGoalDecision(input.decisionContext, newGoals, input.goals, input.today);
        return goalDecision ? { reply: goalCopy[language].decision.question, goalDecision } : { reply: copy.overlap };
      }
    }
    const duplicates = goals.length - newGoals.length;
    if (duplicates && !newGoals.length) return { reply: copy.duplicates };
    const existing = duplicates ? (duplicates === 1 ? copy.oneDuplicate : copy.severalDuplicates) : '';
    const proposals = newGoals.map(values => normalizeGoalSuggestion({ ...values, operation: 'accept' }, input.today, input.goals));
    if (proposals.length && proposals.every(proposal => proposal !== undefined)) {
      if (proposals.length > 1) return { goalProposals: proposals, reply: existing + interpolate(copy.group, { count: proposals.length }) };
      const goalProposal = proposals[0];
      const scope = goalProposal.type === 'step_days' ? '' : goalProposal.activity ? copy.activityScope : copy.workoutScope;
      return { goalProposal, reply: existing + interpolate(copy.ready, { label: proposalLabel(goalProposal, language),
        start: goalProposal.startDate, end: goalProposal.endDate, scope }) };
    }
    return { reply: copy.unverifiable };
  }
  const reply = normalized(input.reply);
  const blocked = isNonCommittingRequest(text);
  const canonical = canonicalEnglishGoalText(text);
  const unsupportedRecurrence = !blocked && /\b(?:(?:por|a la|cada) semana|semanales?)\b/.test(canonical);
  const mentionsGoal = /\b(?:objetivos?|metas?|goals?|targets?)\b/.test(text);
  const goalCommand = !blocked && mentionsGoal && /\b(?:quiero|necesito|establece|crea|define|fija|guarda|guardar|cancela|cancelar|modifica|modificar|want|need|set|create|save|cancel|modify|update|change)\b/.test(text);
  const writeClaim = /\b(?:guarde|registre|acepte|cancele|modifique|actualice)\b/.test(reply)
    || /\bi(?:'ve| have)? (?:(?:already|successfully) )?(?:saved|logged|accepted|cancelled|canceled|changed|updated|created)\b/.test(reply)
    || /\b(?:goals?|targets?) (?:successfully )?(?:saved|accepted|cancelled|canceled|changed|updated|created)\b/.test(reply)
    || (/(?:\bobjetivos?\b.{0,60}\b(?:guardad[oa]|aceptad[oa]|registrad[oa]|cancelad[oa]|modificad[oa]|actualizad[oa])\b|\b(?:guardad[oa]|aceptad[oa]|registrad[oa]|cancelad[oa]|modificad[oa]|actualizad[oa])\b.{0,60}\bobjetivos?\b|\b(?:goal|target)s?\b.{0,60}\b(?:is|are|was|were|has been|have been) (?:saved|accepted|cancelled|canceled|changed|updated|created)\b)/.test(reply)
      && (goalCommand || input.suggestion != null || input.goals.length === 0));
  const confirmationPromise = promisesGoalConfirmation(input.reply)
    || /\bobjetivos?\b/.test(reply) && /confirm|\b(?:propuesta|propon(?:go|emos)|listo para guardar)\b/.test(reply);
  if (goalCommand || unsupportedRecurrence || input.suggestion != null || writeClaim || confirmationPromise) {
    if (input.availability === 'disabled') return { reply: copy.disabled };
    if (input.availability === 'unavailable') return { reply: copy.unavailable };
    if (blocked) return { reply: copy.blocked };
    if (unsupportedRecurrence) return { reply: copy.recurring };
    return { reply: copy.noProposal };
  }
  return { reply: input.reply };
}
