import type { AvatarPreparationCode } from '../lib/avatar.ts';
import type { CoachGoalHistoryFilter } from '../services/coachGoals.ts';
import type { UserGoal, UserSex } from '../types/index.ts';
import type { Catalog } from './language.ts';

interface ProfileMessages {
  cancel: string;
  save: string;
  saving: string;
  retry: string;
  personal: {
    title: string; edit: string; editTitle: string; name: string; sex: string; age: string; years: { one: string; other: string }; height: string;
    sexLabels: Record<UserSex, string>;
    saved: string; saveFailed: string;
    invalid: Record<'name' | 'age' | 'weight' | 'height', string>;
    weight: { current: string; base: string; baseField: string; measured: string; none: string; baseHint: string; help: string };
  };
  photo: {
    previewAlt: string; previewState: string; choose: string; change: string; preparing: string;
    save: string; cancel: string; remove: string; removing: string;
    saved: string; oldPhotoCleanupFailed: string; saveFailed: string; removed: string; removalFailed: string;
    genericPreparationError: string; preparationErrors: Record<AvatarPreparationCode, string>;
  };
  energy: {
    explanationTitle: string; weightMethod: string; expenditureFormula: string; overlap: string;
    goal: string; goalMissing: string; goalControl: string; editGoal: string; edit: string; descriptions: Record<UserGoal, string>;
    adjustment: string; saved: string; saveFailed: string;
  };
  password: {
    title: string; change: string; changeLabel: string; newPassword: string; repeatPassword: string;
    save: string; saved: string; errors: { length: string; mismatch: string; save: string };
  };
  security: { title: string; email: string };
  data: { title: string; explanation: string; action: string; confirm: string; delete: string; deleting: string; deleted: string; deleteFailed: string };
  diagnostics: { title: string; enable: string; stop: string; download: string };
  achievements: {
    title: string; latest: string; total: { one: string; other: string }; loading: string; empty: string; disabled: string;
    history: string; filtersLabel: string; filters: Record<CoachGoalHistoryFilter, string>;
    historyLoading: string; allEmpty: string; filteredEmpty: string; more: string; loadingMore: string;
    featuredFailed: string; missingLatest: string; historyFailed: string; unauthorized: string;
  };
}

export const profileMessages = {
  es: {
    cancel: 'Cancelar', save: 'Guardar cambios', saving: 'Guardando…', retry: 'Reintentar',
    personal: {
      title: 'Datos personales', edit: 'Editar perfil', editTitle: 'Editar datos personales', name: 'Nombre',
      sex: 'Sexo', age: 'Edad', years: { one: 'año', other: 'años' }, height: 'Altura',
      sexLabels: { Masculino: 'Masculino', Femenino: 'Femenino' },
      saved: 'Datos personales guardados.',
      saveFailed: 'No se pudieron guardar los datos. Tu borrador se conserva. Volvé a intentar con Guardar cambios.',
      invalid: {
        name: 'Ingresá tu nombre.', age: 'Ingresá una edad entera de 18 a 120 años.',
        weight: 'Ingresá un peso de 20 a 300 kg.', height: 'Ingresá una altura de 50 a 250 cm.',
      },
      weight: {
        current: 'Peso actual registrado', base: 'Peso base para estimaciones', baseField: 'Peso base para estimaciones (kg)',
        measured: 'Medición del', none: 'Todavía no hay mediciones registradas.',
        baseHint: 'Se usa hasta la primera medición.',
        help: 'Al guardar, se recalculan las estimaciones de los días anteriores a tu primera medición. Si todavía no registraste ninguna, el cambio aplica a todos los días.',
      },
    },
    photo: {
      previewAlt: 'Vista previa de la foto de perfil', previewState: 'Vista previa de la foto', choose: 'Elegir foto de perfil',
      change: 'Cambiar foto', preparing: 'Preparando…', save: 'Guardar foto', cancel: 'Cancelar foto', remove: 'Eliminar foto',
      removing: 'Eliminando…', saved: 'Foto actualizada.', oldPhotoCleanupFailed: 'Foto guardada, pero no se pudo borrar la anterior.',
      saveFailed: 'No pudimos guardar la foto. Intentá nuevamente.', removed: 'Foto eliminada.',
      removalFailed: 'No pudimos eliminar la foto. Intentá nuevamente.', genericPreparationError: 'No pudimos preparar la foto.',
      preparationErrors: {
        heic: 'HEIC/HEIF todavía no es compatible. Elegí una foto JPG, PNG o WebP.',
        unsupported: 'Elegí una foto JPG, PNG o WebP de hasta 10 MB.',
        read: 'No pudimos leer la foto. Probá con otra imagen.',
        size: 'La foto no tiene un tamaño válido.',
        canvas: 'Este navegador no pudo preparar la foto.',
        compression: 'No pudimos reducir la foto a 500 KB. Probá con otra imagen.',
      },
    },
    energy: {
      explanationTitle: 'Cómo calculamos tu gasto',
      weightMethod: 'Para cada fecha, calculamos tu gasto en reposo (TMB) con la última medición disponible hasta ese día. Antes de la primera medición usamos tu peso base.',
      expenditureFormula: 'Gasto estimado = TMB + calorías de pasos + calorías de ejercicio registrados.',
      overlap: 'Pasos y ejercicio pueden solaparse. Usamos los valores registrados sin correcciones.',
      goal: 'Mi objetivo', goalMissing: 'Objetivo sin definir', goalControl: 'Objetivo energético', editGoal: 'Editar objetivo energético', edit: 'Editar',
      descriptions: {
        Déficit: 'La ingesta recomendada queda por debajo de tu gasto estimado.',
        Mantenimiento: 'La ingesta recomendada coincide con tu gasto estimado.',
        Superávit: 'La ingesta recomendada queda por encima de tu gasto estimado.',
      },
      adjustment: 'Al guardar, Calori ajusta tu recomendación energética a este objetivo.',
      saved: 'Objetivo actualizado.', saveFailed: 'No se pudo guardar el objetivo. Tu selección se conserva para que puedas reintentar.',
    },
    password: {
      title: 'Contraseña', change: 'Cambiar', changeLabel: 'Cambiar contraseña', newPassword: 'Nueva contraseña',
      repeatPassword: 'Repetir nueva contraseña', save: 'Guardar contraseña', saved: 'Contraseña actualizada.',
      errors: {
        length: 'La contraseña debe tener al menos 8 caracteres.', mismatch: 'Las contraseñas no coinciden.',
        save: 'No pudimos actualizar la contraseña. Intentá nuevamente.',
      },
    },
    security: { title: 'Cuenta y seguridad', email: 'Correo electrónico' },
    data: {
      title: 'Gestión de datos', explanation: 'Podés borrar de forma permanente las comidas, ejercicios, pasos, agua y mediciones de peso de todos los días de esta cuenta.',
      action: 'Borrar todos los registros', confirm: '¿Borrar todos tus registros diarios?', delete: 'Borrar registros',
      deleting: 'Borrando…', deleted: 'Registros eliminados', deleteFailed: 'No se pudieron borrar los registros. Intentá nuevamente.',
    },
    diagnostics: {
      title: 'Versión de Preview', enable: 'Activar diagnóstico local del teclado', stop: 'Finalizar diagnóstico',
      download: 'Descargar geometría del teclado',
    },
    achievements: {
      title: 'Logros e historial', latest: 'Último logro', total: { one: 'objetivo cumplido', other: 'objetivos cumplidos' },
      loading: 'Consultando tus objetivos…', empty: 'Acá vas a ver tu último logro cuando cumplas un objetivo.',
      disabled: 'El historial de objetivos todavía no está habilitado.',
      history: 'Historial de objetivos', filtersLabel: 'Filtrar objetivos',
      filters: { all: 'Todos', fulfilled: 'Cumplidos', not_reached: 'No alcanzados' },
      historyLoading: 'Consultando el historial…', allEmpty: 'Acá vas a ver tus objetivos finalizados o cancelados.',
      filteredEmpty: 'Todavía no hay objetivos que coincidan con este filtro.', more: 'Cargar más objetivos', loadingMore: 'Cargando…',
      featuredFailed: 'No pudimos consultar tus logros.', missingLatest: 'No pudimos mostrar el último logro.',
      historyFailed: 'No pudimos consultar tu historial de objetivos.',
      unauthorized: 'Tu sesión cambió o no pudo verificarse. Volvé a abrir tus objetivos.',
    },
  },
  en: {
    cancel: 'Cancel', save: 'Save changes', saving: 'Saving…', retry: 'Try again',
    personal: {
      title: 'Personal details', edit: 'Edit profile', editTitle: 'Edit personal details', name: 'Name',
      sex: 'Sex', age: 'Age', years: { one: 'year', other: 'years' }, height: 'Height',
      sexLabels: { Masculino: 'Male', Femenino: 'Female' },
      saved: 'Personal details saved.',
      saveFailed: 'We couldn’t save your details. Your draft is still here. Select Save changes to try again.',
      invalid: {
        name: 'Enter your name.', age: 'Enter your age as a whole number from 18 to 120 years.',
        weight: 'Enter a weight from 20 to 300 kg.', height: 'Enter a height from 50 to 250 cm.',
      },
      weight: {
        current: 'Latest recorded weight', base: 'Weight used for estimates', baseField: 'Weight used for estimates (kg)',
        measured: 'Measured', none: 'You haven’t recorded your weight yet.',
        baseHint: 'Used until your first measurement.',
        help: 'Saving recalculates estimates for days before your first weight measurement. If you haven’t recorded one yet, the change applies to all days.',
      },
    },
    photo: {
      previewAlt: 'Profile photo preview', previewState: 'Photo preview', choose: 'Choose a profile photo',
      change: 'Change photo', preparing: 'Preparing…', save: 'Save photo', cancel: 'Cancel photo', remove: 'Remove photo',
      removing: 'Removing…', saved: 'Profile photo updated.', oldPhotoCleanupFailed: 'Your new photo was saved. We couldn’t remove the previous one.',
      saveFailed: 'We couldn’t save your photo. Try again.', removed: 'Profile photo removed.',
      removalFailed: 'We couldn’t remove your photo. Try again.', genericPreparationError: 'We couldn’t prepare your photo.',
      preparationErrors: {
        heic: 'HEIC and HEIF aren’t supported yet. Choose a JPG, PNG, or WebP photo.',
        unsupported: 'Choose a JPG, PNG, or WebP photo up to 10 MB.',
        read: 'We couldn’t open the photo. Try a different image.',
        size: 'The photo has invalid dimensions.',
        canvas: 'This browser couldn’t prepare the photo.',
        compression: 'We couldn’t reduce the photo to 500 KB. Try a different image.',
      },
    },
    energy: {
      explanationTitle: 'How we calculate your energy expenditure',
      weightMethod: 'We estimate your basal metabolic rate (BMR) for each day using the latest measurement available on that date. For days before your first measurement, we use the weight in your profile.',
      expenditureFormula: 'Estimated energy expenditure = BMR + calories from recorded steps + calories from logged workouts.',
      overlap: 'Steps and workouts can overlap. We use the recorded values as entered.',
      goal: 'My goal', goalMissing: 'No goal set', goalControl: 'Energy goal', editGoal: 'Edit energy goal', edit: 'Edit',
      descriptions: {
        Déficit: 'Your recommended calorie intake is below your estimated energy expenditure.',
        Mantenimiento: 'Your recommended calorie intake matches your estimated energy expenditure.',
        Superávit: 'Your recommended calorie intake is above your estimated energy expenditure.',
      },
      adjustment: 'Saving updates your calorie recommendation to match this goal.',
      saved: 'Goal updated.', saveFailed: 'We couldn’t save your goal. Your selection is still here so you can try again.',
    },
    password: {
      title: 'Password', change: 'Change', changeLabel: 'Change password', newPassword: 'New password',
      repeatPassword: 'Confirm new password', save: 'Save password', saved: 'Password updated.',
      errors: {
        length: 'Your password must be at least 8 characters long.', mismatch: 'The passwords don’t match.',
        save: 'We couldn’t update your password. Try again.',
      },
    },
    security: { title: 'Account and security', email: 'Email' },
    data: {
      title: 'Data management', explanation: 'You can permanently delete all meals, workouts, steps, water, and weight measurements recorded in this account.',
      action: 'Delete all records', confirm: 'Delete all your daily records?', delete: 'Delete records',
      deleting: 'Deleting…', deleted: 'Records deleted', deleteFailed: 'We couldn’t delete your records. Try again.',
    },
    diagnostics: {
      title: 'Preview version', enable: 'Enable local keyboard diagnostics', stop: 'Stop diagnostics',
      download: 'Download keyboard layout data',
    },
    achievements: {
      title: 'Achievements and history', latest: 'Latest achievement', total: { one: 'goal achieved', other: 'goals achieved' },
      loading: 'Loading your goals…', empty: 'Your latest achievement will appear here when you reach a goal.',
      disabled: 'Goal history is not available yet.',
      history: 'Goal history', filtersLabel: 'Filter goals',
      filters: { all: 'All', fulfilled: 'Achieved', not_reached: 'Not reached' },
      historyLoading: 'Loading your goal history…', allEmpty: 'Your finished and canceled goals will appear here.',
      filteredEmpty: 'No goals match this filter yet.', more: 'Load more goals', loadingMore: 'Loading…',
      featuredFailed: 'We couldn’t load your achievements.', missingLatest: 'We couldn’t display your latest achievement.',
      historyFailed: 'We couldn’t load your goal history.',
      unauthorized: 'Your session changed or couldn’t be verified. Reopen your goals to try again.',
    },
  },
} as const satisfies Catalog<ProfileMessages>;
