import { isGoalId, parseGoalValues, type CoachGoalValues } from './coachGoals.ts';

export const MAX_GOAL_DECISION_TOKEN_LENGTH = 12_000;

export type CoachGoalDecisionChoice = 'create' | 'update' | 'cancel';

export const goalDecisionLabels: Record<CoachGoalDecisionChoice, string> = {
  update: 'Modificar objetivo',
  create: 'Crear otro objetivo',
  cancel: 'Cancelar',
};

export interface CoachGoalDecisionInput {
  token: string;
  choice?: CoachGoalDecisionChoice;
}

export interface CoachGoalDecision {
  token: string;
  matches: { existing: CoachGoalValues & { id: string; version: number }; requested: CoachGoalValues }[];
  canModify: boolean;
}

export function parseGoalDecision(value: unknown): CoachGoalDecision | undefined {
  if (!value || typeof value !== 'object') return;
  const { token, matches, canModify } = value as Record<string, unknown>;
  if (typeof token !== 'string' || !token || token.length > MAX_GOAL_DECISION_TOKEN_LENGTH || typeof canModify !== 'boolean' ||
      !Array.isArray(matches) || !matches.length || matches.length > 100) return;
  const validated: CoachGoalDecision['matches'] = [];
  for (const match of matches) {
    const existing = parseGoalValues(match?.existing), requested = parseGoalValues(match?.requested);
    const { id, version } = match?.existing ?? {};
    if (!existing || !requested || !isGoalId(id) || !Number.isSafeInteger(version) || version < 1 ||
        existing.type !== requested.type || existing.activity !== requested.activity ||
        existing.startDate !== requested.startDate || existing.endDate !== requested.endDate ||
        (existing.target === requested.target && existing.stepThreshold === requested.stepThreshold)) return;
    validated.push({ existing: { ...existing, id, version }, requested });
  }
  return { token, matches: validated, canModify };
}
