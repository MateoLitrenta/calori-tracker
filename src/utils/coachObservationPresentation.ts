import { coachObservation as copy } from '../i18n/coachObservation.ts';
import { formatNumber, interpolate, translatePlural, type Language } from '../i18n/language.ts';
import { workoutActivityLabel } from '../i18n/records.ts';
import type { ProactiveInsight } from './coachProactive.ts';

const number = (value: number | string | null) => formatNumber('en', Number(value));
const listFormat = new Intl.ListFormat('en-US', { type: 'conjunction' });
const translatedActivities = (names: readonly string[]) => names.map(activity => workoutActivityLabel('en', activity));
const goalName = (value: string) => {
  const goal = /mi objetivo de (déficit|mantenimiento|superávit)/.exec(value)?.[1];
  return goal ? copy.suggestions.goalNames[goal as keyof typeof copy.suggestions.goalNames] : copy.suggestions.genericGoal;
};

export function localizeCoachSuggestion(prompt: string, language: Language, recentActivities: readonly string[] = []) {
  if (language === 'es') return prompt;
  const messages = copy.suggestions;
  if (prompt.includes('objetivo confirmado')) return messages.goal;
  if (prompt.includes('antes de comparar')) return messages.review;
  const activities = /mis registros de (.*)\?$/.exec(prompt)?.[1];
  if (activities) return interpolate(messages.organize, { activities: recentActivities.length
    ? listFormat.format(translatedActivities(recentActivities)) : activities });
  if (prompt.includes('mi entrenamiento registrado')) return messages.trainingOne;
  const workouts = /mis (\d+) entrenamientos/.exec(prompt)?.[1];
  if (workouts) return interpolate(messages.trainingMany, { count: number(workouts) });
  if (prompt.includes('mi día con pasos')) return messages.stepsOne;
  const stepDays = /mis (\d+) días con pasos/.exec(prompt)?.[1];
  if (stepDays) return interpolate(messages.stepsMany, { count: number(stepDays) });
  const lowCoverage = /comidas registradas en (\d+) de 7 días/.exec(prompt)?.[1];
  if (lowCoverage) return interpolate(messages.foodSparse, { count: number(lowCoverage) });
  const coverage = /mis (\d+) días con comidas/.exec(prompt)?.[1];
  if (coverage) return interpolate(messages.foodCoverage, { count: number(coverage), goal: goalName(prompt) });
  if (prompt.includes('completar mi registro')) return messages.complete;
  if (prompt.includes('mi actividad')) return messages.plan;
  if (prompt.includes('Cómo funciona Calori')) return messages.how;
  if (prompt.includes('registrar mis comidas')) return messages.food;
  if (prompt.includes('registrar una comida')) return messages.meal;
  return prompt;
}

/** Keep the observation ID and evidence scope unchanged across locales. */
export function localizeProactiveInsight(insight: ProactiveInsight, language: Language, recentActivities: readonly string[] = []): ProactiveInsight {
  if (language === 'es') return insight;
  const metrics = insight.metrics;
  const suggestions = insight.suggestions.map(prompt => localizeCoachSuggestion(prompt, language, recentActivities));
  const base = { ...insight, suggestions };

  switch (insight.kind) {
    case 'data_quality': {
      const { title, action, observation, evidence, limitation, prompt } = copy.quality;
      return { ...base, title, actionLabel: action, observation, evidence: [evidence], limitation, prompt };
    }
    case 'goal': {
      const messages = copy.goal;
      const step = metrics.goalType === 'step_days';
      const reached = Number(metrics.registered) >= Number(metrics.target);
      const activity = /entrenamientos de (.+)\.$/.exec(insight.evidence[0])?.[1];
      const unit = step ? messages.stepDays : activity
        ? interpolate(messages.activity, { activity: workoutActivityLabel(language, activity) }) : messages.workouts;
      return { ...base, title: reached ? messages.reached : messages.next,
        actionLabel: reached ? messages.sustain : step ? messages.viewSteps : messages.viewWorkout,
        observation: interpolate(messages.observation, { registered: number(metrics.registered), target: number(metrics.target), unit }),
        evidence: [interpolate(messages.evidence, { target: number(metrics.target), unit }),
          ...(step ? [interpolate(messages.threshold, { steps: number(metrics.stepThreshold) })] : []),
          interpolate(messages.observed, { observed: translatePlural(language, Number(metrics.observedDays), messages.observedDays),
            elapsed: number(metrics.elapsedDays) })],
        limitation: messages.limitation, prompt: reached ? messages.reachedPrompt : messages.nextPrompt };
    }
    case 'training': {
      const messages = copy.training;
      const originalActivities = String(metrics.activities ?? '');
      const activities = translatedActivities(recentActivities.length ? recentActivities : originalActivities ? originalActivities.split(' · ') : []);
      // The evidence ordering distinguishes the two canonical training paths.
      const multipleActivities = insight.evidence[0]?.startsWith('Actividades registradas:');
      const days = interpolate(messages.evidence, { days: number(metrics.workoutDays) });
      return { ...base, title: multipleActivities ? messages.together : messages.start,
        actionLabel: multipleActivities ? messages.organize : messages.choose,
        observation: multipleActivities ? interpolate(messages.observation, { count: number(metrics.workoutCount), days: number(metrics.workoutDays) })
          : interpolate(messages.observationBasic, { workouts: translatePlural(language, Number(metrics.workoutCount), messages.workouts) }),
        evidence: multipleActivities ? [interpolate(messages.activities, { activities: activities.join(' · ') }), days]
          : [days, ...(activities.length ? [interpolate(messages.activity, { activities: activities.join(' · ') })] : [])],
        limitation: multipleActivities ? messages.limitation : messages.limitationBasic,
        prompt: multipleActivities ? interpolate(messages.prompt, { activities: listFormat.format(activities) }) : messages.promptBasic };
    }
    case 'nutrition_logging': {
      const messages = copy.food;
      const changed = metrics.comparison === 'logging_coverage_changed';
      const sparse = Number(metrics.mealDays) < 4;
      const days = number(metrics.mealDays), previous = number(metrics.previousMealDays);
      return { ...base, title: changed ? messages.changed : sparse ? messages.sparse : messages.continuous,
        actionLabel: changed ? messages.understand : sparse ? messages.complete : messages.review,
        observation: changed ? interpolate(messages.comparison, { days, previous })
          : interpolate(messages.observation, { days, conclusion: sparse ? messages.observationSparse : messages.observationContinuous }),
        evidence: [interpolate(messages.evidence, { meals: translatePlural(language, Number(metrics.mealCount), messages.meals), days }),
          ...(changed ? [interpolate(messages.previous, { days: previous })] : [])], limitation: messages.limitation,
        prompt: changed ? messages.comparePrompt : sparse ? messages.sparsePrompt : interpolate(messages.continuousPrompt, { goal: goalName(insight.prompt) }) };
    }
    case 'steps': {
      const messages = copy.steps;
      const enough = Number(metrics.stepDays) >= 4;
      const days = number(metrics.stepDays);
      return { ...base, title: enough ? messages.enough : messages.sparse, actionLabel: messages.action,
        observation: interpolate(messages.observation, { days, conclusion: enough ? messages.conclusion : messages.conclusionSparse }),
        evidence: [interpolate(messages.evidence, { days }),
          ...(enough ? [interpolate(messages.average, { steps: number(metrics.averageSteps) })] : [])],
        limitation: messages.limitation, prompt: messages.prompt };
    }
    case 'incomplete':
    case 'getting_started': {
      const { title, action, observation, evidence, prompt } = insight.kind === 'incomplete' ? copy.incomplete : copy.empty;
      return { ...base, title, actionLabel: action, observation, evidence: [evidence], limitation: copy.incompleteLimitation, prompt };
    }
  }
}
