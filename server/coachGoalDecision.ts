import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { isGoalStartAllowed, parseGoalValues, type CoachGoal, type CoachGoalProposal, type CoachGoalValues } from '../src/utils/coachGoals.ts';
import { MAX_GOAL_DECISION_TOKEN_LENGTH, type CoachGoalDecision, type CoachGoalDecisionChoice } from '../src/utils/coachGoalDecision.ts';
import { normalizeGoalSuggestion } from './coachGoals.ts';
import { apiServiceKey } from './mobileStagingContext.ts';
import type { Language } from '../src/i18n/language.ts';
import { goalCopy } from './coachGoalCopy.ts';

type DecisionContext = { owner: string; conversation: string };
type GoalSnapshot = CoachGoalValues & { id: string; version: number };
type Decision = DecisionContext & {
  schema: 1;
  nonce: string;
  expiresAt: number;
  requested: CoachGoalValues[];
  existing: GoalSnapshot[];
};
type DecisionResult = {
  reply: string;
  goalDecision?: CoachGoalDecision;
  goalProposal?: CoachGoalProposal;
  goalProposals?: CoachGoalProposal[];
};

export const decisionQuestion = goalCopy.es.decision.question;
const scopeMatches = (a: CoachGoalValues, b: CoachGoalValues) => a.type === b.type && a.activity === b.activity
  && a.startDate === b.startDate && a.endDate === b.endDate;
const valuesMatch = (a: CoachGoalValues, b: CoachGoalValues) => scopeMatches(a, b)
  && a.target === b.target && a.stepThreshold === b.stepThreshold;
const sameSnapshot = (a: GoalSnapshot, b: GoalSnapshot) => a.id === b.id && a.version === b.version && valuesMatch(a, b);

function matchingSnapshots(goals: CoachGoal[], requested: CoachGoalValues, today: string): GoalSnapshot[] {
  return goals.filter(goal => goal.status === 'active' && goal.endDate >= today && scopeMatches(goal, requested))
    .map(goal => ({ ...parseGoalValues(goal)!, id: goal.id, version: goal.version }))
    .sort((a, b) => a.id.localeCompare(b.id));
}

function decisionView(token: string, decision: Decision): CoachGoalDecision {
  // Each requested goal needs its own unambiguous row for a batch update.
  const entries = decision.requested.map(requested => ({ requested, existing: decision.existing.filter(row => scopeMatches(row, requested)) }));
  const canModify = entries.every(({ existing }) => existing.length === 1)
    && new Set(entries.map(({ existing }) => existing[0]?.id)).size === entries.length;
  return { token, canModify, matches: entries.flatMap(({ requested, existing }) =>
    existing.map(goal => ({ existing: goal, requested }))) };
}

const sign = (body: string, key: string) => createHmac('sha256', key).update('calori:coach-goal-decision:v1:').update(body).digest();

export function issueGoalDecision(context: DecisionContext | undefined, requested: CoachGoalValues[],
  goals: CoachGoal[], today: string): CoachGoalDecision | undefined {
  const key = apiServiceKey();
  if (!key || !context || requested.length > 8) return;
  const existing = new Map(requested.flatMap(values => matchingSnapshots(goals, values, today)).map(row => [row.id, row]));
  const decision: Decision = { ...context, schema: 1, nonce: randomUUID(), expiresAt: Date.now() + 30 * 60_000,
    requested, existing: [...existing.values()].sort((a, b) => a.id.localeCompare(b.id)) };
  const body = Buffer.from(JSON.stringify(decision)).toString('base64url');
  const token = body + '.' + sign(body, key).toString('base64url');
  if (token.length > MAX_GOAL_DECISION_TOKEN_LENGTH || requested.length * existing.size > 100) return;
  return decisionView(token, decision);
}

function open(token: string, context: DecisionContext): Decision | undefined {
  const key = apiServiceKey();
  if (!key || token.length > MAX_GOAL_DECISION_TOKEN_LENGTH || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$/.test(token)) return;
  const [body, signature] = token.split('.');
  const expected = sign(body, key);
  const received = Buffer.from(signature, 'base64url');
  if (received.length !== expected.length || !timingSafeEqual(expected, received)) return;
  try {
    // Only a payload issued by this server reaches here. The version lets
    // future revisions expire old representations without accepting them.
    const decision = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as Decision;
    if (decision.schema === 1 && decision.owner === context.owner && decision.conversation === context.conversation
      && Date.now() < decision.expiresAt) return decision;
  } catch { /* Treat an unreadable token as expired. */ }
}

const choiceLexicon: Record<CoachGoalDecisionChoice, Set<string>> = {
  create: new Set('crear crea crealo creemos agregar agrega agregalo anadir anade sumar nuevo nueva otro otra create add new another'.split(' ')),
  update: new Set('modificar modifica modificalo modifiquemos modifiquemoslo cambiar cambia cambialo cambiemos cambiemoslo editar edita actualizar actualiza ajustar ajusta update modify change adjust edit'.split(' ')),
  cancel: new Set('cancelar cancela cancelalo cancelemos descartar descarta descartalo olvidar olvidalo cancel discard forget'.split(' ')),
};
const choiceGrammar = new Set(('acepto dale si claro bueno bien ok okay quiero quisiese quisiera prefiero elijo elegi podemos vamos a por favor me lo la el un una uno esa ese que tengo existente actual mi objetivo meta de los las este esta decision propuesta pendiente esto eso entonces gracias '
  + 'i we want would like to please yes sure prefer choose the my it this that one goal target existing current proposal pending thanks thank you instead lets let s go ahead with').split(' '));

export function interpretGoalDecision(text: string): CoachGoalDecisionChoice | undefined {
  if (/["“”«»?¿]/u.test(text)) return;
  const tokens: string[] = text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  if (!tokens.length || tokens.length > 18) return;
  // Unknown words, negation and alternatives never choose for the user.
  if (tokens.some(token => !choiceGrammar.has(token) && !Object.values(choiceLexicon).some(forms => forms.has(token)))) return;
  const choices = (Object.keys(choiceLexicon) as CoachGoalDecisionChoice[])
    .filter(choice => tokens.some(token => choiceLexicon[choice].has(token)));
  if (choices.length !== 1) return;
  if (choices[0] === 'create' && ((tokens.includes('un') && tokens.includes('nuevo') && tokens.includes('objetivo'))
    || (tokens.includes('una') && tokens.includes('nueva') && tokens.includes('meta'))
    || (tokens.includes('a') && tokens.includes('new') && (tokens.includes('goal') || tokens.includes('target'))))) return;
  if (choices[0] === 'cancel' && (tokens.includes('mi') || tokens.includes('my'))
    && ['objetivo', 'meta', 'goal', 'target'].some(word => tokens.includes(word))) return;
  return choices[0];
}

function stableProposalId(nonce: string, index: number) {
  // A response retried before confirmation must prepare the same creation
  // IDs. After a save the current scope also prevents reissuing the cards.
  const hash = createHmac('sha256', nonce).update(String(index)).digest('hex');
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-4${hash.slice(13, 16)}-8${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
}

export async function resolveGoalDecision(token: string, context: DecisionContext, choice: CoachGoalDecisionChoice | undefined,
  today: string, readGoals: () => Promise<{ goals: CoachGoal[]; hasMore: boolean }>,
  wasCreated: (ids: string[]) => Promise<boolean>, language: Language = 'es'): Promise<DecisionResult> {
  const copy = goalCopy[language].decision;
  const decision = open(token, context);
  if (!decision) return { reply: copy.stale };
  if (choice === 'cancel') return { reply: copy.cancelled };
  const goalDecision = decisionView(token, decision);
  if (!choice) return { reply: copy.choose, goalDecision };
  let current: Awaited<ReturnType<typeof readGoals>>;
  try { current = await readGoals(); }
  catch { return { reply: copy.unavailable, goalDecision }; }
  if (current.hasMore) return { reply: copy.unavailable, goalDecision };
  if (decision.requested.some(requested => {
    const existing = decision.existing.filter(row => scopeMatches(row, requested));
    const actual = matchingSnapshots(current.goals, requested, today);
    return !isGoalStartAllowed(requested, today) || actual.length !== existing.length
      || actual.some((row, index) => !sameSnapshot(row, existing[index]));
  })) return { reply: copy.stale };
  if (choice === 'update' && !goalDecision.canModify) {
    return { reply: copy.multiple, goalDecision };
  }
  const proposals = decision.requested.map((requested, index) => choice === 'create'
    ? { ...requested, operation: 'accept' as const, id: stableProposalId(decision.nonce, index) }
    : normalizeGoalSuggestion({ ...requested, id: decision.existing.find(row => scopeMatches(row, requested))?.id,
      operation: 'update' }, today, current.goals));
  if (!proposals.every((proposal): proposal is CoachGoalProposal => proposal !== undefined)) return { reply: copy.stale };
  if (choice === 'create') {
    try {
      if (await wasCreated(proposals.map(proposal => proposal.id))) return { reply: copy.stale };
    } catch { return { reply: copy.unavailable, goalDecision }; }
  }
  const reply = proposals.length > 1 ? copy.group : choice === 'update' ? copy.updated : copy.created;
  return proposals.length === 1 ? { reply, goalProposal: proposals[0] } : { reply, goalProposals: proposals };
}
