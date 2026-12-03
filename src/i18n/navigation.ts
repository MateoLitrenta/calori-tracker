import type { Catalog } from './language.ts';

type TabLabels = Record<'home' | 'chat' | 'charts' | 'profile', string>;

interface NavigationMessages {
  tabs: TabLabels;
  primary: string;
  loading: string;
  loadingView: TabLabels;
  shell: { loadingSession: string; profileUnavailable: string; retry: string; blockedDraft: string; pendingOperation: string };
  discardDraft: { title: string; description: string; cancel: string; confirm: string };
  avatar: { photo: string; empty: string };
  sidebar: { theme: string; account: string; signInOrRegister: string };
  settings: { title: string; appearance: string; appearanceHint: string; language: string };
  skeleton: {
    coach: { subtitle: string; goals: string; history: string; new: string; conversation: string };
    profile: {
      photo: string; personal: string; editProfile: string; currentWeight: string; measured: string;
      baseWeight: string; height: string; age: string; sex: string; energyMethod: string;
      goal: string; goalHint: string; edit: string; achievements: string; achieved: string;
      achievementsHint: string; goalHistory: string; account: string; email: string; password: string;
      change: string; management: string;
    };
    insights: {
      week: string; month: string; year: string; intake: string; comparableExpenditure: string;
      intakeVsExpenditure: string; activity: string; comparison: string;
    };
  };
}

export const appearanceThemes = ['system', 'light', 'dark'] as const;

export const navigation = {
  es: {
    tabs: { home: 'Inicio', chat: 'Coach', charts: 'Datos', profile: 'Perfil' },
    primary: 'Navegación principal',
    loading: 'Cargando',
    loadingView: { home: 'Cargando Inicio…', chat: 'Cargando Coach…', charts: 'Cargando Datos…', profile: 'Cargando Perfil…' },
    shell: {
      loadingSession: 'Cargando sesión…', profileUnavailable: 'No pudimos cargar tu perfil.', retry: 'Reintentar',
      blockedDraft: 'Guardá o cerrá el registro en edición antes de cambiar de sección. Tu borrador se conserva.',
      pendingOperation: 'Esperá a que termine la operación antes de cambiar de sección.',
    },
    discardDraft: {
      title: '¿Descartar los cambios?', description: 'Los cambios sin guardar se perderán.',
      cancel: 'Seguir editando', confirm: 'Descartar cambios',
    },
    avatar: { photo: 'Foto de perfil', empty: 'Sin foto de perfil' },
    sidebar: { theme: 'Tema Visual', account: 'Usuario', signInOrRegister: 'Ingresar / Registrarse' },
    settings: { title: 'Configuración', appearance: 'Apariencia', appearanceHint: 'Elegí cómo querés ver Calori.', language: 'Idioma' },
    skeleton: {
      coach: { subtitle: 'Nutrición y entrenamiento', goals: 'Mis objetivos', history: 'Historial', new: 'Nueva', conversation: ' conversación' },
      profile: {
        photo: 'Cambiar foto', personal: 'Datos personales', editProfile: 'Editar perfil',
        currentWeight: 'Peso actual registrado', measured: 'Medición del {date}',
        baseWeight: 'Peso base para estimaciones', height: 'Altura', age: 'Edad', sex: 'Sexo',
        energyMethod: 'Cómo calculamos tu gasto', goal: 'Mi objetivo',
        goalHint: 'La ingesta recomendada coincide con tu gasto estimado.', edit: 'Editar',
        achievements: 'Logros y objetivos', achieved: 'objetivos cumplidos',
        achievementsHint: 'Acá vas a ver tu último logro cuando cumplas un objetivo.', goalHistory: 'Historial de objetivos',
        account: 'Cuenta y seguridad', email: 'Correo electrónico', password: 'Contraseña', change: 'Cambiar', management: 'Gestión de datos',
      },
      insights: {
        week: 'Semana', month: 'Mes', year: 'Año', intake: 'Consumidas', comparableExpenditure: 'Gasto comparable',
        intakeVsExpenditure: 'Consumidas vs gasto', activity: 'Actividad', comparison: 'Comparado con el período anterior',
      },
    },
  },
  en: {
    tabs: { home: 'Home', chat: 'Coach', charts: 'Insights', profile: 'Profile' },
    primary: 'Main navigation',
    loading: 'Loading',
    loadingView: { home: 'Loading Home…', chat: 'Loading Coach…', charts: 'Loading Insights…', profile: 'Loading Profile…' },
    shell: {
      loadingSession: 'Loading session…', profileUnavailable: 'We couldn’t load your profile.', retry: 'Try again',
      blockedDraft: 'Save or close the entry you’re editing before switching sections. Your draft is kept.',
      pendingOperation: 'Wait for the current action to finish before switching sections.',
    },
    discardDraft: {
      title: 'Discard changes?', description: 'Unsaved changes will be lost.',
      cancel: 'Keep editing', confirm: 'Discard changes',
    },
    avatar: { photo: 'Profile photo', empty: 'No profile photo' },
    sidebar: { theme: 'Theme', account: 'User', signInOrRegister: 'Sign in / Sign up' },
    settings: { title: 'Settings', appearance: 'Appearance', appearanceHint: 'Choose how Calori looks.', language: 'Language' },
    skeleton: {
      coach: { subtitle: 'Nutrition and training', goals: 'My goals', history: 'History', new: 'New', conversation: ' conversation' },
      profile: {
        photo: 'Change photo', personal: 'Personal details', editProfile: 'Edit profile',
        currentWeight: 'Latest recorded weight', measured: 'Measured {date}',
        baseWeight: 'Weight used for estimates', height: 'Height', age: 'Age', sex: 'Sex',
        energyMethod: 'How we calculate your energy expenditure', goal: 'My goal',
        goalHint: 'Your recommended intake matches your estimated energy expenditure.', edit: 'Edit',
        achievements: 'Achievements and goals', achieved: 'goals achieved',
        achievementsHint: 'Your latest achievement will appear here when you reach a goal.', goalHistory: 'Goal history',
        account: 'Account and security', email: 'Email', password: 'Password', change: 'Change', management: 'Data management',
      },
      insights: {
        week: 'Week', month: 'Month', year: 'Year', intake: 'Intake', comparableExpenditure: 'Comparable expenditure',
        intakeVsExpenditure: 'Intake vs. expenditure', activity: 'Activity', comparison: 'Compared with the previous period',
      },
    },
  },
} as const satisfies Catalog<NavigationMessages>;
