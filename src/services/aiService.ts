import type { Language } from '../i18n/language.ts';
import { aiMessages } from '../i18n/aiMessages.ts';
import type { CoachContext } from '../utils/coachContext';
import { requestAI, type AIRequestContext } from './aiTransport.ts';
import { MEAL_MACRO_KEYS, normalizeMacroGrams, readMealMacros, type MealMacros } from '../lib/mealMacros.ts';
import { parseGoalProposal, promisesGoalConfirmation, type CoachGoalProposal } from '../utils/coachGoals.ts';
import { parseGoalDecision, type CoachGoalDecision, type CoachGoalDecisionInput } from '../utils/coachGoalDecision.ts';

export interface ChatMessage {
  role: 'user' | 'bot';
  text: string;
  localTime?: string;
}

export type MediaAttachment =
  | { kind: 'audio'; mimeType: string; data: string }
  | { kind: 'image'; mimeType: string; data: string };

type EstimateResult = { calories: number; assumptions: string[]; estimated: true };
async function estimate(body: Record<string, unknown>, language: Language): Promise<EstimateResult & { description?: string; activity?: string }> {
  const result = await requestAI({ mode: 'estimate', ...body, language });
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

export function validActions(value: unknown, today: string): DataAction[] {
  if (!Array.isArray(value) || !isValidDateStr(today)) return [];
  const positive = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0;
  const text = (s: unknown) => typeof s === 'string' && s.trim().length > 0;
  const time = (s: unknown) => typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
  const details = (s: unknown) => s === undefined || typeof s === 'string';
  return value.filter((a): a is DataAction => {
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
      case 'add_water': return !a.estimated && positive(p.water);
      case 'set_weight': return !a.estimated && positive(p.weight);
      default: return false;
    }
  });
}

export type CoachPresentationHint = 'none' | 'today_summary' | 'nutrition_recent' | 'training_recent';

export function normalizeCoachPresentation(value: unknown): CoachPresentationHint {
  return value === 'today_summary' || value === 'nutrition_recent' || value === 'training_recent' ? value : 'none';
}

export async function generateAIResponse(
  messages: ChatMessage[],
  systemInstruction: string,
  today: string,
  attachment?: MediaAttachment,
  coachContext?: CoachContext,
  proactiveInsightId?: string,
  goalContext?: { conversationId: string; decision?: CoachGoalDecisionInput },
  language: Language = 'es',
): Promise<{ reply: string; actions: unknown; presentation: CoachPresentationHint; goalProposal?: CoachGoalProposal;
  goalProposals?: CoachGoalProposal[]; goalDecision?: CoachGoalDecision }> {
  const payload = await requestAI({
    messages: messages.map(({ role, text, localTime }) => ({ role, text, localTime })),
    systemInstruction, language,
    today,
    ...(coachContext ? { coachContext } : {}),
    ...(proactiveInsightId ? { proactiveInsightId } : {}),
    ...(goalContext ? { goalConversationId: goalContext.conversationId } : {}),
    ...(goalContext?.decision ? { goalDecision: goalContext.decision } : {}),
    ...(attachment ? { attachment } : {})
  });
  if (typeof payload.reply !== 'string' || !payload.reply.trim()) {
    throw new Error(aiMessages[language].empty);
  }

  const actions = payload.actions ?? [];
  const presentation = !coachContext || attachment?.kind === 'image' || (Array.isArray(actions) && actions.length > 0)
    ? 'none' : normalizeCoachPresentation(payload.presentation);
  const result = { reply: payload.reply.trim(), actions, presentation };
  if (attachment || !Array.isArray(actions) || actions.length) return result;
  const withoutGoals = () => promisesGoalConfirmation(result.reply)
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
      new Set(proposals.map(proposal => proposal.id)).size === proposals.length) {
      return { ...result, goalProposals: proposals };
    }
    return withoutGoals();
  }
  const goalProposal = parseGoalProposal(payload.goalProposal);
  return goalProposal ? { ...result, goalProposal } : withoutGoals();
}

export async function transcribeAudio(attachment: Extract<MediaAttachment, { kind: 'audio' }>, language: Language = 'es',
  context?: AIRequestContext): Promise<string> {
  const payload = await requestAI({ mode: 'transcribe', attachment, language }, undefined, context);
  if (typeof payload.transcript !== 'string' || !payload.transcript.trim()) {
    throw new Error(aiMessages[language].audio);
  }
  return payload.transcript.trim();
}
