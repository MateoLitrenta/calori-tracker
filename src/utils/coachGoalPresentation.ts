import { englishGoalProgress, englishProposalRecall } from './coachEnglishQueries.ts';
import type { CoachGoal } from './coachGoals.ts';
import { goalPresentation } from '../i18n/goalPresentation.ts';
import { formatDate, formatNumber, translatePlural, type Language } from '../i18n/language.ts';

export function goalLabel(goal: Pick<CoachGoal, 'type' | 'target' | 'stepThreshold'>, language: Language = 'es') {
  const forms = goalPresentation[language].labels[goal.type];
  return goal.type === 'workout_sessions' ? translatePlural(language, goal.target, forms)
    : translatePlural(language, goal.target, forms, { steps: formatNumber(language, goal.stepThreshold!) });
}

export function coachGoalDateLabel(date: string, language: Language = 'es') {
  return formatDate(language, new Date(`${date}T12:00:00`), { day: 'numeric', month: 'short', year: 'numeric' });
}

const requestToShow = '(?:me (?:pasas|mostras|mandas|envias|podes (?:pasar|mostrar|mandar|enviar))|pasame|mostrame|mandame|enviame)';
const goalProposalRecall = new RegExp(`^${requestToShow} (?:las propuestas de objetivos?(?: pendientes)?|las propuestas pendientes de objetivos?)$`);
const genericProposalRecall = new RegExp(`^${requestToShow} las propuestas(?: pendientes)?$`);
const pronounProposalRecall = /^(?:me (?:los|las) (?:pasas|mostras|mandas|envias|podes (?:pasar|mostrar|mandar|enviar))|(?:pasame|mostrame|mandame|enviame)l[oa]s)$/;

export function goalProposalRecallQuery(text: string): 'explicit' | 'referential' | undefined {
  const query = text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/^[¿¡\s]+|[?.!\s]+$/g, '').replace(/\s+/g, ' ')
    .replace(/^por favor,?\s+|,?\s+por favor$/g, '').replace(/ (?:otra vez|de nuevo)$/, '');
  const english = englishProposalRecall(query);
  if (english) return english;
  if (goalProposalRecall.test(query)) return 'explicit';
  if (genericProposalRecall.test(query) || pronounProposalRecall.test(query)) return 'referential';
}

export function goalProgressQuery(text: string): 'workout_sessions' | 'step_days' | 'all' | undefined {
  const query = text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
  if (/\b(?:registra\w*|anota\w*|carga\w*|agrega\w*|cancel\w*|modifica\w*|cambiar)\b/.test(query)) return;
  const english = englishGoalProgress(query);
  if (english) return english;
  const mentionsGoal = /\b(?:objetivos?|metas?)\b/.test(query);
  const asksForGoal = mentionsGoal && !/\b(?:crea\w*|nuev[oa]s?|fij\w*|defin\w*|establec\w*)\b/.test(query)
    && (/^[¿\s]*(?:como|cual(?:es)?|que|cuant[oa]s?)\b/.test(query)
      || /^(?:mis (?:objetivos|metas)|(?:quiero |podes |puedes )?(?:ver|consultar|mostrar|saber|mostrame)\b)/.test(query));
  if (asksForGoal || /cuantas?\b.*\b(?:sesiones|entrenamientos|dias)\b.*\bfaltan|como (?:voy|vengo)\b.*(?:entren|pasos)/.test(query)) {
    return /pasos/.test(query) ? 'step_days' : /entren|sesiones/.test(query) ? 'workout_sessions' : 'all';
  }
}
