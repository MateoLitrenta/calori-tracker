import type { Catalog } from './language.ts';
import type { CommercialFeature } from '../lib/commercialExperience.ts';

const es = {
  features: { coach: 'El Coach conversacional', mealEstimate: 'La estimación de comidas',
    workoutEstimate: 'La estimación de entrenamientos', dictation: 'El dictado',
    goals: 'La creación de objetivos deportivos', analysisDays: 'El análisis de este período' } satisfies Record<CommercialFeature, string>,
  requiresPlan: '{feature} requiere otro plan.',
  compare: 'Comparar con {plan}',
  availableAgain: 'Cupo disponible a partir de',
  dismiss: 'Cerrar aviso de suscripción',
  coachWelcome: {
    title: 'Tus registros, en conversación',
    description: 'Con Coach en Pro podés hacer preguntas sobre lo que ya registraste en Calori.',
    balance: 'Entendé tu balance energético de la semana.',
    workout: 'Estimá un entrenamiento a partir de su descripción.',
    goals: 'Proponé un objetivo deportivo y revisalo antes de guardarlo.',
    compare: 'Conocer Pro',
  },
  modalityLimit: { image: 'Llegaste al límite diario de fotografías con IA.', audio: 'Llegaste al límite diario de dictados.' },
  modalityAlternative: { image: 'Podés describir la comida por escrito si aún tenés cupo de IA, o registrarla manualmente.',
    audio: 'Si aún tenés cupo de IA, podés escribir tu mensaje.' },
  alternatives: {
    coach: 'Podés leer tus conversaciones anteriores y consultar tus datos en Inicio y Datos.',
    mealEstimate: 'El registro manual y tu historial siguen disponibles.',
    workoutEstimate: 'Podés cargar la actividad y sus datos manualmente.',
    dictation: 'Podés escribir tu mensaje al Coach.',
    goals: 'Podés consultar, seguir y cancelar los objetivos ya confirmados.',
    analysisDays: 'Podés usar una ventana incluida en tu plan o consultar el historial completo en Datos.',
  } satisfies Record<CommercialFeature, string>,
};

export const commercialContextCopy = {
  es,
  en: {
    features: { coach: 'Conversational Coach', mealEstimate: 'Meal estimation',
      workoutEstimate: 'Workout estimation', dictation: 'Dictation',
      goals: 'Creating fitness goals', analysisDays: 'Analysis for this period' },
    requiresPlan: '{feature} requires a different plan.',
    compare: 'Compare with {plan}',
    availableAgain: 'Requests available again on',
    dismiss: 'Dismiss subscription notice',
    coachWelcome: {
      title: 'Talk through your activity',
      description: 'With Coach in Pro, you can ask questions about what you’ve logged in Calori.',
      balance: 'Understand your energy balance for the week.',
      workout: 'Estimate a workout from a description.',
      goals: 'Propose a fitness goal and review it before saving.',
      compare: 'Explore Pro',
    },
    modalityLimit: { image: 'You’ve reached your daily AI photo limit.', audio: 'You’ve reached your daily dictation limit.' },
    modalityAlternative: { image: 'If you have AI requests left, describe the meal in text. You can also log it manually.',
      audio: 'If you have AI requests left, you can type your message.' },
    alternatives: {
      coach: 'You can read past conversations and view your records in Home and Insights.',
      mealEstimate: 'Manual logging and your history are still available.',
      workoutEstimate: 'You can enter the activity and its details manually.',
      dictation: 'You can type a message to Coach.',
      goals: 'You can view, track and cancel your existing goals.',
      analysisDays: 'Use a period included in your plan or view your full history in Insights.',
    },
  },
} satisfies Catalog<typeof es>;
