import type { UserSex } from '../types/index.ts';
import type { Catalog } from './language.ts';

export type RegistrationPreference = 'meals' | 'workouts' | 'both';
type PersonalField = 'name' | 'age' | 'sex' | 'height' | 'weight';
type Step = { label: string; title: string; description?: string };
type ToolCopy = { intro: string; photo: string; ai: string; coach: string };

interface OnboardingMessages {
  steps: readonly [Step, Step, Step, Step];
  progress: string;
  progressLabel: string;
  stepCompleted: string;
  eyebrow: string;
  readyEyebrow: string;
  fields: Record<PersonalField, string>;
  fieldErrors: Record<PersonalField, string>;
  years: string;
  namePlaceholder: string;
  chooseOption: string;
  sex: Record<UserSex, string>;
  validationSummary: string;
  preferenceLabel: string;
  preferences: Record<RegistrationPreference, { label: string; description: string }>;
  tools: { photo: string; ai: string; coach: string };
  toolsByPreference: Record<RegistrationPreference, ToolCopy>;
  readyNote: string;
  saveError: string;
  savingStatus: string;
  completedStatus: string;
  back: string;
  next: string;
  finish: string;
  saving: string;
  completed: string;
  footer: string;
}

export const onboarding = {
  es: {
    steps: [
      { label: 'Tu perfil', title: 'Contanos un poco sobre vos', description: 'Empecemos con lo esencial. Después podés actualizar estos datos en tu perfil.' },
      { label: 'Tu registro', title: '¿Qué querés registrar?', description: 'Elegí por dónde empezar. Todas las herramientas van a estar disponibles.' },
      { label: 'Tus herramientas', title: 'Un poco de ayuda, a tu manera.' },
      { label: 'Todo listo', title: 'Todo listo.', description: 'Tu espacio para registrar, entender y seguir a tu ritmo.' },
    ],
    progress: 'Paso {step} de {total}',
    progressLabel: 'Progreso de la configuración',
    stepCompleted: '{label}, completado',
    eyebrow: 'Hagamos lugar a tus hábitos',
    readyEyebrow: 'A tu ritmo, cada día',
    fields: { name: 'Nombre', age: 'Edad', sex: 'Sexo', height: 'Altura', weight: 'Peso' },
    fieldErrors: {
      name: 'Ingresá tu nombre.', age: 'Ingresá una edad entera de 18 a 120 años.', sex: 'Seleccioná una opción.',
      height: 'Ingresá una altura mayor que 0, en cm.', weight: 'Ingresá un peso mayor que 0, en kg.',
    },
    years: 'años',
    namePlaceholder: 'Tu nombre',
    chooseOption: 'Seleccioná',
    sex: { Masculino: 'Masculino', Femenino: 'Femenino' },
    validationSummary: 'Revisá los campos indicados para continuar.',
    preferenceLabel: 'Qué querés registrar',
    preferences: {
      meals: { label: 'Comidas', description: 'Lo que comés, en un solo lugar.' },
      workouts: { label: 'Entrenamientos', description: 'Un espacio para tu movimiento.' },
      both: { label: 'Ambos', description: 'Una mirada completa de tu día.' },
    },
    tools: { photo: 'Foto', ai: 'IA', coach: 'Coach' },
    toolsByPreference: {
      meals: {
        intro: 'Tres formas de hacer más simple tu registro de comidas.', photo: 'Estimá una comida con una foto.',
        ai: 'Usá IA para ayudarte a completar las calorías de una comida.', coach: 'Preguntale a Calori sobre tus últimos días.',
      },
      workouts: {
        intro: 'Herramientas para acompañar tu movimiento y tu día.', photo: 'Si también querés sumar una comida, podés empezar con una foto.',
        ai: 'Usá IA para ayudarte a estimar las calorías de un entrenamiento.', coach: 'Preguntale a Calori sobre la actividad de tus últimos días.',
      },
      both: {
        intro: 'Comidas y movimiento, con un poco de ayuda cuando la necesites.', photo: 'Estimá una comida con una foto.',
        ai: 'Usá IA para ayudarte a completar calorías.', coach: 'Preguntale a Calori sobre tus últimos días.',
      },
    },
    readyNote: 'Podés empezar con un solo registro. Lo demás, paso a paso.',
    saveError: 'No pudimos guardar tu perfil. Tus datos siguen acá; intentá de nuevo.',
    savingStatus: 'Guardando tu perfil…',
    completedStatus: 'Tu perfil está listo. Abriendo Calori…',
    back: 'Anterior', next: 'Continuar', finish: 'Entrar a Calori', saving: 'Guardando…', completed: 'Perfil listo',
    footer: 'Un día a la vez.',
  },
  en: {
    steps: [
      { label: 'Your profile', title: 'Tell us a little about yourself', description: 'Start with the basics. You can update these details in your profile later.' },
      { label: 'What to log', title: 'What do you want to log?', description: 'Choose where to start. You’ll still have access to every tool.' },
      { label: 'Your tools', title: 'A little help when you need it.' },
      { label: 'All set', title: 'You’re all set.', description: 'Log your day and see how you’re doing at your own pace.' },
    ],
    progress: 'Step {step} of {total}',
    progressLabel: 'Setup progress',
    stepCompleted: '{label}, complete',
    eyebrow: 'Make room for your habits',
    readyEyebrow: 'Take it one day at a time',
    fields: { name: 'Name', age: 'Age', sex: 'Sex', height: 'Height', weight: 'Weight' },
    fieldErrors: {
      name: 'Enter your name.', age: 'Enter an age from 18 to 120 in whole years.', sex: 'Choose an option.',
      height: 'Enter a height greater than 0 in cm.', weight: 'Enter a weight greater than 0 in kg.',
    },
    years: 'years',
    namePlaceholder: 'Your name',
    chooseOption: 'Choose an option',
    sex: { Masculino: 'Male', Femenino: 'Female' },
    validationSummary: 'Check the highlighted fields to continue.',
    preferenceLabel: 'What you want to log',
    preferences: {
      meals: { label: 'Meals', description: 'Keep what you eat in one place.' },
      workouts: { label: 'Workouts', description: 'Keep track of how you move.' },
      both: { label: 'Both', description: 'Get the full picture of your day.' },
    },
    tools: { photo: 'Photo', ai: 'AI', coach: 'Coach' },
    toolsByPreference: {
      meals: {
        intro: 'Three ways to make logging meals easier.', photo: 'Estimate a meal from a photo.',
        ai: 'Use AI to help estimate the calories in a meal.', coach: 'Ask Calori about the past few days.',
      },
      workouts: {
        intro: 'Tools to help you track your activity and your day.', photo: 'You can also log a meal by starting with a photo.',
        ai: 'Use AI to help estimate the calories you burned during a workout.', coach: 'Ask Calori about your activity over the past few days.',
      },
      both: {
        intro: 'Log meals and workouts, with a little help when you need it.', photo: 'Estimate a meal from a photo.',
        ai: 'Use AI to help estimate calories.', coach: 'Ask Calori about the past few days.',
      },
    },
    readyNote: 'Start with a single entry and take it from there.',
    saveError: 'We couldn’t save your profile. Your information is still here. Try again.',
    savingStatus: 'Saving your profile…',
    completedStatus: 'Your profile is ready. Opening Calori…',
    back: 'Back', next: 'Continue', finish: 'Go to Calori', saving: 'Saving…', completed: 'Profile ready',
    footer: 'One day at a time.',
  },
} as const satisfies Catalog<OnboardingMessages>;
