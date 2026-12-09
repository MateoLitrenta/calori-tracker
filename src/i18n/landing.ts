const es = {
  metadata: {
    title: 'Calori Tracker | Nutrición, entrenamiento y Coach IA',
    description: 'Registrá comidas con texto, foto o voz, seguí tus entrenamientos y entendé tu evolución con un Coach IA que conoce tus registros.',
    locale: 'es_AR',
    imageAlt: 'Inicio de Calori Tracker con un balance energético y hábitos de ejemplo',
  },
  nav: {
    brandHome: 'Calori, inicio',
    sectionsLabel: 'Secciones de Calori',
    mobileLabel: 'Navegación móvil',
    login: 'Iniciar sesión',
    register: 'Empezá gratis',
    sections: {
      registro: 'Registro',
      coach: 'Coach',
      entrenamiento: 'Entrenamiento',
      objetivos: 'Objetivos',
      evolucion: 'Evolución',
      planes: 'Planes',
      preguntas: 'Preguntas',
    },
  },
  skip: 'Ir al contenido',
  hero: {
    headline: 'Más que contar calorías.',
    emphasis: 'Entendé tu progreso.',
    intro: 'Registrá tus comidas y entrenamientos, entendé tu balance y conocé el Coach IA de los planes que lo incluyen.',
    howItWorks: 'Cómo funciona',
    demoCaption: 'Calori con datos de demostración.',
    desktopAlt: 'Inicio de Calori con el balance energético y los registros de pasos, agua y peso',
    phoneAlt: 'Conversación de demostración en Coach, en la vista móvil',
  },
  register: {
    label: 'Registro inteligente',
    title: 'De tu plato a tu registro.',
    intro: 'Calori estima alimentos, porciones y calorías a partir de lo que le contás o mostrás. Revisá la propuesta, ajustá lo que haga falta y guardala en tu día.',
    methods: {
      text: { label: 'Texto', description: 'Escribí lo que comiste.' },
      photo: { label: 'Foto', description: 'Mostrá lo que hay en tu plato.' },
      voice: { label: 'Voz', description: 'Dictale el registro al Coach.' },
    },
    estimateAlt: 'Foto del plato de pollo, arroz y verduras con la estimación editable y la acción Guardar comida',
    estimateCaption: 'Revisá la estimación',
    receiptAlt: 'Confirmación y registro guardado del almuerzo en Inicio',
    receiptCaption: 'Guardá la comida en tu día',
  },
  coach: {
    label: 'Coach IA',
    title: 'Tu próximo paso, con contexto.',
    intro: 'Conversá sobre cómo venís y pasá de la pregunta a una propuesta concreta. Acá, Coach comenta el balance del día y prepara el registro de una caminata de 20 minutos. Podés revisar sus propuestas de comidas, entrenamientos u objetivos antes de guardar.',
    alt: 'Conversación de demostración con el contexto del día y una propuesta de entrenamiento para revisar y confirmar',
  },
  training: {
    label: 'Entrenamiento',
    title: 'Cada entrenamiento cuenta.',
    intro: 'Gimnasio, fútbol o running. Registrá cuánto duró la actividad y consultá el gasto estimado junto al resto de tu día.',
    alt: 'Registros de entrenamiento en Calori con gimnasio, fútbol y running, duración y gasto estimado',
  },
  goals: {
    label: 'Objetivos inteligentes',
    title: 'Metas concretas. Avances visibles.',
    intro: 'Pedile a Coach metas como completar 12 sesiones de gimnasio y 8 salidas a correr. Confirmá cada propuesta por separado y mirá cómo cerró el período en el historial de Perfil.',
    proposalsAlt: 'Propuestas deportivas en Coach con confirmación independiente por objetivo',
    proposalsCaption: 'Propuestas y confirmaciones en Coach',
    achievementAlt: 'Último logro cumplido e historial de objetivos en Perfil',
    achievementCaption: 'Último logro e historial en Perfil',
  },
  evolution: {
    label: 'Evolución',
    title: 'Mirá más allá de un día.',
    home: { leading: 'En', label: 'Inicio', trailing: ', consultá el balance y tus registros de pasos, agua y peso.' },
    data: { leading: 'En', label: 'Datos', trailing: ', compará consumo y gasto estimado por semana, mes o año, y abrí el detalle de cada período.' },
    alt: 'Datos de Calori con los selectores Semana, Mes y Año y el gráfico de consumo frente a gasto comparable',
    caption: 'Balance y gráficos en Datos',
  },
  plans: {
    title: 'Planes de Calori',
    salesUnavailable: 'La contratación de planes pagos todavía no está disponible.',
    noCharge: 'Sin cargo',
    aiRequests: 'Solicitudes de IA',
    requestLimits: '{day} al día · {month} al mes',
    descriptions: {
      free: 'Registro manual y estimaciones de comidas por texto o foto.',
      pro: 'Coach, estimaciones de comidas y entrenamientos, y dictado.',
      ultra: 'Coach con períodos de análisis más amplios y mayor cupo de IA.',
    },
  },
  faq: {
    title: 'Preguntas frecuentes',
    questions: {
      introduction: {
        question: '¿Qué es Calori?',
        answer: 'Calori es una app para registrar comidas y entrenamientos, consultar tu balance energético y seguir tus objetivos. Los planes con Coach permiten conversar sobre tus registros.',
      },
      estimation: {
        question: '¿Cómo funcionan las estimaciones mediante IA?',
        answer: 'Calori puede usar la foto o la descripción de una comida para proponer alimentos, porciones y calorías aproximadas. El resultado depende de los datos disponibles, los ingredientes y la preparación.',
      },
      review: {
        question: '¿Puedo corregir una estimación antes de guardarla?',
        answer: 'Sí. Podés revisar la propuesta, ajustar los detalles y confirmar cuando esté lista.',
      },
      workouts: {
        question: '¿Puedo registrar entrenamientos?',
        answer: 'Sí. Podés registrar gimnasio, fútbol, running y otras actividades, con su duración y gasto estimado.',
      },
      coach: {
        question: '¿Cómo funciona el Coach?',
        answer: 'En los planes que lo incluyen, Coach usa el contexto de los registros disponibles para responder sobre tu evolución o preparar propuestas de comidas, entrenamientos y objetivos. Sus respuestas son orientativas.',
      },
      start: {
        question: '¿Puedo empezar gratis?',
        answer: 'Sí. Podés crear una cuenta gratis y empezar a registrar tus comidas y entrenamientos.',
      },
    },
  },
  final: {
    title: 'Empezá con lo que hiciste hoy.',
    intro: 'Creá tu cuenta y registrá tu primera comida o entrenamiento.',
  },
  footer: { linksLabel: 'Enlaces de Calori', terms: 'Términos', privacy: 'Privacidad', refunds: 'Reembolsos y arrepentimiento', contact: 'Contacto', consumerActions: 'Solicitudes de consumidores', supportArea: 'Área responsable: Atención al cliente de Calori', supportHours: 'Atención: lunes a viernes hábiles, de 9:00 a 17:00 (hora de Argentina)', withdrawal: 'BOTÓN DE ARREPENTIMIENTO', cancelService: 'BOTÓN DE BAJA DE SERVICIO' },
} as const;

type TranslationShape<T> = T extends string ? string : { [Key in keyof T]: TranslationShape<T[Key]> };
export type LandingCopy = TranslationShape<typeof es>;

const en = {
  metadata: {
    title: 'Calori Tracker | Nutrition, Workouts and AI Coach',
    description: 'Log meals by text, photo or voice, track your workouts, and understand your progress with an AI Coach that uses your logs for context.',
    locale: 'en_US',
    imageAlt: 'Calori Tracker home screen with a sample energy balance and habits',
  },
  nav: {
    brandHome: 'Calori home',
    sectionsLabel: 'Calori sections',
    mobileLabel: 'Mobile navigation',
    login: 'Log in',
    register: 'Get started for free',
    sections: {
      registro: 'Food logging',
      coach: 'Coach',
      entrenamiento: 'Workouts',
      objetivos: 'Goals',
      evolucion: 'Progress',
      planes: 'Plans',
      preguntas: 'FAQ',
    },
  },
  skip: 'Skip to content',
  hero: {
    headline: 'More than calorie counting.',
    emphasis: 'Understand your progress.',
    intro: 'Log your meals and workouts, understand your energy balance, and explore the AI Coach available on eligible plans.',
    howItWorks: 'How it works',
    demoCaption: 'Calori with sample data.',
    desktopAlt: 'Calori home screen with energy balance, steps, water and weight logs',
    phoneAlt: 'A sample Coach conversation in the mobile app',
  },
  register: {
    label: 'Smart food logging',
    title: 'From plate to log.',
    intro: 'Tell Calori what you ate or show it a photo. It suggests foods, portions and calorie estimates. Review the suggestion, make any changes, and save the meal to your log.',
    methods: {
      text: { label: 'Text', description: 'Type what you ate.' },
      photo: { label: 'Photo', description: 'Show what’s on your plate.' },
      voice: { label: 'Voice', description: 'Dictate your entry to Coach.' },
    },
    estimateAlt: 'Photo of chicken, rice and vegetables with an editable estimate and a save meal button',
    estimateCaption: 'Review the estimate',
    receiptAlt: 'The home screen confirms that lunch was saved and shows it in the log',
    receiptCaption: 'Save the meal to your log',
  },
  coach: {
    label: 'AI Coach',
    title: 'Your next step, informed by your logs.',
    intro: 'Ask how you’re doing and get a suggestion you can use. Here, Coach reviews the day’s energy balance and drafts an entry for a 20-minute walk. You can review suggested meals, workouts and goals before saving them.',
    alt: 'A sample Coach conversation about the day’s energy balance with a workout suggestion to review and confirm',
  },
  training: {
    label: 'Training',
    title: 'Make every workout count.',
    intro: 'Gym sessions, soccer or running. Log how long you trained and see the estimated calories burned alongside the rest of your day.',
    alt: 'Calori workout logs for gym sessions, soccer and running, with duration and estimated calories burned',
  },
  goals: {
    label: 'Smart goals',
    title: 'Clear goals. Visible progress.',
    intro: 'Set goals with Coach, such as 12 gym sessions and 8 runs. Confirm each suggestion separately, then check the outcome in your Profile history.',
    proposalsAlt: 'Workout goal suggestions in Coach with a separate confirmation button for each goal',
    proposalsCaption: 'Review and confirm goals in Coach',
    achievementAlt: 'The most recent completed goal and goal history in Profile',
    achievementCaption: 'Latest achievement and history in Profile',
  },
  evolution: {
    label: 'Progress',
    title: 'See beyond a single day.',
    home: { leading: 'On the', label: 'Home', trailing: ' tab, see your energy balance and check your steps, water and weight logs.' },
    data: { leading: 'On the', label: 'Data', trailing: ' tab, compare intake with estimated expenditure by week, month or year, and explore each period in more detail.' },
    alt: 'Calori data screen with week, month and year controls and a chart of intake versus comparable energy expenditure',
    caption: 'Energy balance and charts in Data',
  },
  plans: {
    title: 'Calori plans',
    salesUnavailable: 'Paid subscriptions are not available yet.',
    noCharge: 'No charge',
    aiRequests: 'AI requests',
    requestLimits: '{day} a day · {month} a month',
    descriptions: {
      free: 'Manual logging and meal estimates from text or photos.',
      pro: 'Coach, meal and workout estimates, and dictation.',
      ultra: 'Coach with longer analysis periods and higher AI limits.',
    },
  },
  faq: {
    title: 'Frequently asked questions',
    questions: {
      introduction: {
        question: 'What is Calori?',
        answer: 'Calori is an app for logging meals and workouts, checking your energy balance, and tracking your goals. Plans with Coach let you talk about what you’ve logged.',
      },
      estimation: {
        question: 'How do AI estimates work?',
        answer: 'Calori can use a meal photo or description to suggest foods, portions and approximate calories. The estimate depends on the information available, the ingredients and how the meal was prepared.',
      },
      review: {
        question: 'Can I correct an estimate before saving it?',
        answer: 'Yes. Review the suggestion, adjust the details, and confirm when you’re ready.',
      },
      workouts: {
        question: 'Can I log workouts?',
        answer: 'Yes. You can log gym sessions, soccer, running and other activities, including how long you trained and your estimated calorie burn.',
      },
      coach: {
        question: 'How does Coach work?',
        answer: 'On eligible plans, Coach uses the records you’ve logged to answer questions about your progress or draft suggestions for meals, workouts and goals. Its answers are for guidance.',
      },
      start: {
        question: 'Can I get started for free?',
        answer: 'Yes. Create a free account and start logging your meals and workouts.',
      },
    },
  },
  final: {
    title: 'Start with what you did today.',
    intro: 'Create an account and log your first meal or workout.',
  },
  footer: { linksLabel: 'Calori links', terms: 'Terms', privacy: 'Privacy', refunds: 'Refunds & withdrawal', contact: 'Contact', consumerActions: 'Consumer requests', supportArea: 'Responsible team: Calori Customer Support', supportHours: 'Hours: Monday–Friday, business days, 9:00 AM–5:00 PM (Argentina time, UTC−3)', withdrawal: 'WITHDRAWAL REQUEST', cancelService: 'SERVICE CANCELLATION' },
} as const satisfies LandingCopy;

export const landing = { es, en };
