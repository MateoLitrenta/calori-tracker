import type { Catalog } from '../src/i18n/language.ts';

const es = {
  disabled: 'Los objetivos persistentes no están habilitados. La decisión se cerró.',
  noPending: 'En este envío no hay propuestas pendientes para recuperar. Si querés preparar una nueva, indicame cuál.',
  invalidPlan: 'No pude preparar el plan con esta respuesta. Podés volver a pedirlo con las restricciones que quieras conservar.',
  missingProposal: 'No pude preparar una propuesta para confirmar. Si querés crear un objetivo, indicame qué querés seguir.',
  timeKnown: 'Ya tengo la hora del registro ({time}). No pude preparar la propuesta con esta respuesta; intentá nuevamente con los detalles del registro.',
  future: 'Puedo registrar comidas y entrenamientos de hoy o de fechas pasadas, pero no futuras. ¿Qué fecha querés usar?',
  todayOnly: 'Por ahora solo puedo registrar agua, pasos y peso del día actual.',
  time: 'hora', duration: 'duración en minutos', conjunction: ' y ', question: '¿Me indicás {fields}?',
  meal: '{fields} de la comida', workout: '{fields} del entrenamiento', onDate: ' del {date}',
  noWrite: 'Para guardar un registro, revisá la propuesta y usá el botón de confirmación.',
};
export const coachChatCopy = {
  es,
  en: {
    disabled: 'Saved goals are unavailable. This decision has been closed.',
    noPending: 'There are no pending proposals to retrieve in this message. Which goal would you like to prepare?',
    invalidPlan: 'I couldn’t prepare the plan from that response. Try again with the constraints you’d like to keep.',
    missingProposal: 'I couldn’t prepare a proposal to confirm. What would you like to track?',
    timeKnown: 'I have the time for this entry ({time}). I couldn’t prepare the proposal. Please try again with the entry details.',
    future: 'You can log meals and workouts for today or a past date. Which date would you like to use?',
    todayOnly: 'You can currently log water, steps and weight for today only.',
    time: 'time', duration: 'duration in minutes', conjunction: ' and ', question: 'Could you tell me {fields}?',
    meal: 'the {fields} of the meal', workout: 'the {fields} of the workout', onDate: ' on {date}',
    noWrite: 'To save an entry, review the proposal and use its confirmation button.',
  },
} satisfies Catalog<typeof es>;
