import type { Catalog } from './language.ts';
import type { BillingPeriod, PlanId, SubscriptionStatus } from '../types/commercial.ts';

const es = {
  plans: { free: 'Gratis', pro: 'Pro', ultra: 'Ultra' } satisfies Record<PlanId, string>,
  periods: { month: 'Mensual', year: 'Anual' } satisfies Record<BillingPeriod, string>,
  price: { free: 'Gratis', monthly: '{price} por mes', annual: '{price} por año, con pago por adelantado' },
  subscription: {
    pending: 'Pendiente', active: 'Activa', past_due: 'Pago pendiente',
    cancelled: 'Cancelada', expired: 'Vencida', refunded: 'Reembolsada',
  } satisfies Record<SubscriptionStatus, string>,
  capabilities: {
    coach: 'Coach conversacional', mealEstimate: 'Estimaciones de comidas', workoutEstimate: 'Estimaciones de entrenamientos',
    dictation: 'Dictado', analysisDays: 'Análisis de {days} días', planning: 'Planificación', goals: 'Objetivos deportivos',
    planningNone: 'Sin planificación', planningBasic: 'Planificación básica', planningAdvanced: 'Planificación avanzada',
    photos: 'Fotografías', audio: 'Dictados', manual: 'Registro manual e historial',
  },
  usage: { used: '{count} de {limit} usadas', remaining: 'Disponibles: {count}', dailyReset: 'Próximo reinicio diario: {date}',
    monthlyReset: 'Próximo reinicio mensual: {date}' },
  notices: { renewing: 'Renovación automática', endsAtPeriodEnd: 'Finaliza al terminar el período' },
  errors: {
    commercial_daily_limit: 'Alcanzaste el cupo diario de IA. Podés seguir registrando datos manualmente.',
    commercial_monthly_limit: 'Alcanzaste el cupo mensual de IA. Podés seguir registrando datos manualmente.',
    commercial_modality_limit: 'Alcanzaste el cupo diario para este tipo de entrada.',
    commercial_feature_unavailable: 'Tu plan vigente no incluye esta función.',
    commercial_active_goal_limit: 'Tu plan no admite más objetivos activos. Podés seguir consultando y cancelando tus objetivos actuales.',
    commercial_duplicate: 'Esta solicitud ya se procesó o está en curso. Revisá el resultado antes de volver a enviarla.',
    commercial_idempotency_conflict: 'Esta solicitud no coincide con la operación anterior.',
    commercial_invalid_operation: 'La referencia de la solicitud no es válida.',
    commercial_unavailable: 'No pudimos verificar tu plan o tu cupo. Intentá nuevamente.',
  },
};

export type CommercialErrorCode = keyof typeof es.errors;
export const commercialCopy = {
  es,
  en: {
    plans: { free: 'Free', pro: 'Pro', ultra: 'Ultra' },
    periods: { month: 'Monthly', year: 'Annual' },
    price: { free: 'Free', monthly: '{price} a month', annual: '{price} a year, paid upfront' },
    subscription: { pending: 'Pending', active: 'Active', past_due: 'Past due', cancelled: 'Cancelled', expired: 'Expired', refunded: 'Refunded' },
    capabilities: {
      coach: 'Conversational Coach', mealEstimate: 'Meal estimates', workoutEstimate: 'Workout estimates',
      dictation: 'Dictation', analysisDays: '{days}-day analysis', planning: 'Planning', goals: 'Fitness goals',
      planningNone: 'No planning', planningBasic: 'Basic planning', planningAdvanced: 'Advanced planning',
      photos: 'Photos', audio: 'Dictations', manual: 'Manual logging and history',
    },
    usage: { used: '{count} of {limit} used', remaining: '{count} available', dailyReset: 'Next daily reset: {date}',
      monthlyReset: 'Next monthly reset: {date}' },
    notices: { renewing: 'Auto-renews', endsAtPeriodEnd: 'Ends at the end of the billing period' },
    errors: {
      commercial_daily_limit: 'You’ve reached your daily AI limit. You can still log entries manually.',
      commercial_monthly_limit: 'You’ve reached your monthly AI limit. You can still log entries manually.',
      commercial_modality_limit: 'You’ve reached your daily limit for this type of input.',
      commercial_feature_unavailable: 'Your current plan doesn’t include this feature.',
      commercial_active_goal_limit: 'Your plan doesn’t allow more active goals. You can still view or cancel your existing goals.',
      commercial_duplicate: 'This request was already processed or is still running. Check the result before submitting again.',
      commercial_idempotency_conflict: 'This request does not match the previous operation.',
      commercial_invalid_operation: 'The request reference is invalid.',
      commercial_unavailable: 'We couldn’t verify your plan or allowance. Try again.',
    },
  },
} satisfies Catalog<typeof es>;

export function isCommercialError(code: unknown): code is CommercialErrorCode {
  return typeof code === 'string' && Object.hasOwn(es.errors, code);
}
