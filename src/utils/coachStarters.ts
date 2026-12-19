import type { ProactiveInsight } from './coachProactive.ts';

// Rank only the already eligible welcome buttons, before localization. Never
// turn a preference into prompt text or change the Coach's main observation.
export function orderCoachStarters(starters: string[], kind: ProactiveInsight['kind'], interests?: readonly string[]) {
  if (kind === 'data_quality' || starters.length < 2 || !Array.isArray(interests) || !interests.length) return starters;
  const prefers = (prompt: string) =>
    (interests.includes('training') && /entrenamiento|mi actividad/.test(prompt)) ||
    (interests.includes('food') && /comida|completar mi registro/.test(prompt)) ||
    (interests.includes('goals') && prompt.includes('objetivo confirmado')) ||
    (interests.includes('progress') && /pasos registrados|días con comidas registradas|últimos 7 días/.test(prompt)) ||
    (interests.includes('motivate') && /próximo paso|empezar a registrar/.test(prompt));
  return [...starters].sort((a, b) => Number(prefers(b)) - Number(prefers(a)));
}
