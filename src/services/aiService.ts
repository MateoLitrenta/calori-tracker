import type { Language } from '../i18n/language.ts';
import { aiMessages } from '../i18n/aiMessages.ts';
import type { CoachContext } from '../utils/coachContext';
import { coach } from '../i18n/coach.ts';
import { batchIssue, batchQuestion, isValidDateStr, parseActionBatch } from '../lib/coachActions.ts';
import { claimsWrite, habitFollowupIssue, missingRecordReply, recordContext, recordRequest, reviewReply } from '../lib/coachReplyReview.ts';
import { AIRequestError, requestAI, type AIRequestContext } from './aiTransport.ts';
import { readMealMacros, type MealMacros } from '../lib/mealMacros.ts';
import { parseGoalProposal, promisesGoalConfirmation, type CoachGoalProposal } from '../utils/coachGoals.ts';
import { parseGoalDecision, type CoachGoalDecision, type CoachGoalDecisionInput } from '../utils/coachGoalDecision.ts';

export interface ChatMessage {
  role: 'user' | 'bot';
  text: string;
  localTime?: string;
  /** Local terminal record event. Never an authorization or a receipt. */
  recordClosed?: boolean;
}

export type MediaAttachment =
  | { kind: 'audio'; mimeType: string; data: string }
  | { kind: 'image'; mimeType: string; data: string };

type EstimateResult = { calories: number; assumptions: string[]; estimated: true };
async function estimate(body: Record<string, unknown>, language: Language): Promise<EstimateResult & { description?: string; activity?: string }> {
  const result = await requestAI({ mode: 'estimate', ...body, language });
  if (result.status === 'insufficient_quantity') throw new AIRequestError(aiMessages[language].estimate, 422, 'insufficient_quantity');
  if (result.status === 'insufficient_activity') throw new AIRequestError(aiMessages[language].estimate, 422, 'insufficient_activity');
  if (result.status === 'insufficient_food') throw new AIRequestError(aiMessages[language].estimate, 422, 'insufficient_food');
  if (result.estimated !== true || !Number.isFinite(result.calories) || result.calories <= 0) {
    throw new Error(aiMessages[language].estimate);
  }
  return result;
}

export async function estimateMeal(input: { name: string; details: string; type: string; attachment?: Extract<MediaAttachment, { kind: 'image' }> },
  language: Language = 'es'): Promise<EstimateResult & MealMacros & { description: string }> {
  const result = await estimate({ estimateType: 'meal', text: input.name, details: `Tipo: ${input.type}. ${input.details}`, attachment: input.attachment }, language);
  if (typeof result.description !== 'string') throw new Error(aiMessages[language].estimate);
  return { ...result, ...readMealMacros(result), description: result.description };
}

export function estimateWorkout(input: { activity: string; duration: number; details: string; profile: { sex: string; age: number; weight: number; height: number } }, language: Language = 'es') {
  return estimate({ estimateType: 'workout', text: input.activity, details: input.details, duration: input.duration, profile: input.profile }, language) as Promise<EstimateResult & { activity: string }>;
}

export { validActions, isValidDateStr, type DataAction } from '../lib/coachActions.ts';

export type CoachPresentationHint = 'none' | 'today_summary' | 'nutrition_recent' | 'training_recent';

export function normalizeCoachPresentation(value: unknown): CoachPresentationHint {
  return value === 'today_summary' || value === 'nutrition_recent' || value === 'training_recent' ? value : 'none';
}

export async function generateAIResponse(
  messages: ChatMessage[],
  _systemInstruction: string,
  today: string,
  attachment?: MediaAttachment,
  coachContext?: CoachContext,
  proactiveInsightId?: string,
  goalContext?: { conversationId: string; decision?: CoachGoalDecisionInput },
  language: Language = 'es',
  dictationId?: string,
  expectedOwner?: string,
  mealDraft?: string,
): Promise<{ reply: string; mealDraft?:string; pendingDictation?: boolean; actions: unknown; presentation: CoachPresentationHint; goalProposal?: CoachGoalProposal;
  goalProposals?: CoachGoalProposal[]; goalDecision?: CoachGoalDecision }> {
  const payload = await requestAI({
    ...(mealDraft ? {mealDraft} : {}),
    messages: messages.map(({ role, text, localTime, recordClosed }) => ({ role, text, localTime,
      ...(role === 'bot' && recordClosed === true ? { recordClosed:true } : {}) })),
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone, language, ...(dictationId ? { dictationId } : {}),
    today,
    ...(coachContext ? { coachContext } : {}),
    ...(proactiveInsightId ? { proactiveInsightId } : {}),
    ...(goalContext ? { goalConversationId: goalContext.conversationId } : {}),
    ...(goalContext?.decision ? { goalDecision: goalContext.decision } : {}),
    ...(attachment ? { attachment } : {})
  }, undefined, { expectedOwner });
  if (typeof payload.reply !== 'string' || !payload.reply.trim()) {
    throw new Error(aiMessages[language].empty);
  }

  const actions = payload.actions ?? [];
  const goalFields = [payload.goalProposal,payload.goalProposals,payload.goalDecision].filter(field => field != null);
  const invalid = { reply:aiMessages[language].invalidProposal, actions:[], presentation:'none' as const };
  if (!Array.isArray(actions) || goalFields.length > 1 || (goalFields.length && (attachment || actions.length))) return invalid;
  if (actions.length) {
    const parsed = parseActionBatch(actions, today);
    if (parsed.length !== actions.length) {
      const copy = coach[language].error;
      const future = actions.some(a => isValidDateStr(a?.payload?.dateStr) && a.payload.dateStr > today);
      const otherDayHabit = actions.some(a => isValidDateStr(a?.payload?.dateStr) && a.payload.dateStr !== today &&
        ['set_steps','set_weight','add_water'].includes(a.type));
      return { ...invalid, reply: otherDayHabit ? batchQuestion('date', language) : future ? copy.futureRecord : copy.invalidRecord };
    }
    const issue = habitFollowupIssue(messages, parsed, today) ?? batchIssue(parsed, messages.at(-1)?.text ?? '', today);
    if (issue) return { ...invalid, reply:batchQuestion(issue, language) };
  }
  // Older servers may return arbitrary provider prose for a write request.
  // Keep CALORI's own notices and verified flows, never synthesize a receipt.
  const constraints = recordContext(messages, today);
  const followup = habitFollowupIssue(messages, [], today, constraints);
  if (!actions.length && !goalFields.length && (payload.recordNotice !== true || claimsWrite(payload.reply)) &&
      (followup || recordRequest(messages.at(-1)?.text ?? '', constraints))) {
    if (followup) return { ...invalid, reply: batchQuestion(followup, language) };
    if (promisesGoalConfirmation(payload.reply)) return invalid;
    return { ...invalid, reply: missingRecordReply(messages.at(-1)?.text ?? '', payload.reply, today, language) };
  }
  const presentation = !coachContext || attachment?.kind === 'image' || actions.length
    ? 'none' : normalizeCoachPresentation(payload.presentation);
  const result = { ...(typeof payload.mealDraft === 'string' ? {mealDraft:payload.mealDraft} : {}), reply: reviewReply(payload.reply.trim(), language, actions.length ? 'record' : 'none'), actions, presentation,
    ...(dictationId && payload.pendingDictation === true ? { pendingDictation: true } : {}) };
  if (attachment || actions.length) return result;
  const withoutGoals = () => goalFields.length || promisesGoalConfirmation(result.reply)
    ? { ...result, reply: aiMessages[language].invalidProposal }
    : result;
  if (payload.goalDecision !== undefined) {
    const goalDecision = parseGoalDecision(payload.goalDecision);
    return goalDecision && payload.goalProposal === undefined && payload.goalProposals === undefined
      ? { ...result, presentation: 'none', goalDecision }
      : { ...result, presentation: 'none', reply: aiMessages[language].invalidDecision };
  }
  if (Array.isArray(payload.goalProposals)) {
    if (payload.goalProposals.length < 2 || payload.goalProposals.length > 8) return withoutGoals();
    const proposals = (payload.goalProposals as unknown[]).map(parseGoalProposal);
    if (proposals.every((proposal): proposal is CoachGoalProposal => proposal?.operation === 'accept' || proposal?.operation === 'update') &&
      new Set(proposals.map(proposal => proposal.id)).size === proposals.length &&
      new Set(proposals.map(p => JSON.stringify([p.type, p.activity, p.startDate, p.endDate]))).size === proposals.length) {
      return { ...result, reply:reviewReply(result.reply,language,'goals'), goalProposals: proposals };
    }
    return withoutGoals();
  }
  const goalProposal = parseGoalProposal(payload.goalProposal);
  return goalProposal ? { ...result, reply:reviewReply(result.reply,language,'goal'), goalProposal } : withoutGoals();
}

export async function transcribeAudio(attachment: Extract<MediaAttachment, { kind: 'audio' }>, language: Language = 'es',
  context?: AIRequestContext): Promise<string> {
  const payload = await requestAI({ mode: 'transcribe', attachment, language }, undefined, context);
  if (typeof payload.transcript !== 'string' || !payload.transcript.trim()) {
    throw new Error(aiMessages[language].audio);
  }
  return payload.transcript.trim();
}
