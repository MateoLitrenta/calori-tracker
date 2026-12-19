import type { Catalog } from './language.ts';

const es = {
  session: 'Tu sesión expiró. Volvé a iniciar sesión.',
  quota: 'Alcanzaste el límite de consultas por hoy para esta modalidad.',
  invalid: 'Revisá los datos enviados e intentá nuevamente.',
  format: 'No pude validar la respuesta. No se guardaron registros. Intentá nuevamente.',
  offline: 'No pudimos conectar con el asistente. Intentá nuevamente.',
  estimate: 'No pude estimar las calorías con esa respuesta. Intentá nuevamente.',
  empty: 'La IA respondió sin contenido.',
  invalidProposal: 'No recibí una propuesta válida para confirmar.',
  invalidDecision: 'No recibí una decisión válida para revisar.',
  audio: 'No se pudo entender el audio. Intentá nuevamente.',
};
export const aiMessages = {
  es,
  en: {
    session: 'Your session expired. Sign in again.',
    quota: 'You’ve reached today’s request limit for this type of input.',
    invalid: 'Check the information you sent and try again.',
    format: 'Could not validate the response. No records were saved. Try again.',
    offline: 'We couldn’t reach the assistant. Try again.',
    estimate: 'Unable to estimate calories from that response. Try again.',
    empty: 'The assistant returned an empty response.',
    invalidProposal: 'There was no valid proposal to confirm.',
    invalidDecision: 'There was no valid goal decision to review.',
    audio: 'The audio could not be understood. Try again.',
  },
} satisfies Catalog<typeof es>;
