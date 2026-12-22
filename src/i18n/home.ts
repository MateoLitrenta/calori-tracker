import { format, parseISO } from 'date-fns';
import { enUS } from 'date-fns/locale/en-US';
import { es } from 'date-fns/locale/es';
import type { Catalog, Language } from './language.ts';

const spanish = {
  today: 'Hoy',
  activity: 'Tu actividad',
  blockedDay: 'Guardá o cerrá el registro en edición antes de cambiar de día. Tu borrador se conserva.',
  returnToDraft: 'Volver al registro en edición',
  dateNavigation: {
    title: 'Fecha de Inicio', past: 'Fecha anterior', previousWeek: 'Semana anterior', nextWeek: 'Semana siguiente',
    open: 'Abrir calendario mensual', weekDays: 'Días de la semana; desplazamiento horizontal si es necesario',
    weekRange: 'lun–dom', future: 'Fecha futura, no disponible',
    choose: 'Elegir fecha', close: 'Cerrar calendario', previousMonth: 'Mes anterior', nextMonth: 'Mes siguiente',
    help: 'Flechas para recorrer fechas; Inicio y Fin para los extremos de la semana; RePág y AvPág para cambiar de mes. Enter o espacio selecciona. Escape cierra sin cambiar el día.',
    blocked: 'El día no cambió. Cerrá el calendario y guardá o cerrá el registro en edición antes de elegir otra fecha.',
    selected: 'Seleccionado: {date}',
  },
  weekdays: ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'],
  summaries: { day: 'Resumen del día', week: 'Resumen de la Semana', month: 'Resumen del Mes', year: 'Resumen del Año' },
  energy: {
    intake: 'Calorías consumidas', expenditure: 'Gasto estimado', total: 'Balance acumulado', summary: 'Resumen energético',
    provisional: 'Balance provisional', balance: 'Balance energético', noEnergy: 'Sin datos de energía', withoutMeals: 'Sin comidas registradas',
    emptyHint: 'Agregá una comida para ver tu balance.',
    noData: 'Sin datos', periodBasis: 'Según los registros disponibles del período.', dayBasis: 'Según tus registros. El día puede estar incompleto.',
    average: 'Promedio diario: {value} kcal/día', comparison: 'Consumo registrado y gasto estimado a la misma escala',
    breakdown: 'Ver desglose', scale: 'Comparación en kcal · misma escala', basedOnLogs: 'Según tus registros',
    basalOnly: 'El gasto incluye la estimación basal. Sin registros de ingesta o actividad, todavía no se puede interpretar el balance del día.',
    sameScale: 'Las dos barras usan la misma escala. La mayor cifra del día ocupa todo el ancho.',
    noIntake: 'Sin ingesta registrada', bmr: 'TMB', steps: 'Pasos', exercise: 'Ejercicio',
    provisionalPrefix: 'Saldo provisional con los registros disponibles:',
    provisionalSuffix: 'Falta registrar comidas para interpretar el balance del día.',
    estimate: 'Balance estimado: {value} kcal con los registros disponibles.',
    days: { one: '{count} día con datos.', other: '{count} días con datos.' },
    mealCount: { one: '{count} comida', other: '{count} comidas' },
    workoutCount: { one: '{count} ejercicio', other: '{count} ejercicios' },
  },
  habits: {
    label: 'Hábitos', accessible: 'Agua, pasos y peso', water: 'Agua', steps: 'Pasos', weight: 'Peso',
    saving: 'Guardando…', editing: 'Editando', saved: 'Guardado',
    waterAmount: 'Cantidad de agua (ml)', editAmount: 'Editar cantidad', editWater: 'Editar cantidad de agua',
    decreaseWater: 'Restar 250 ml de agua', increaseWater: 'Sumar 250 ml de agua',
    stepTotal: 'Total de pasos', editSteps: 'Editar pasos', editStepTotal: 'Editar total de pasos',
    stepCount: { one: '{count} paso', other: '{count} pasos' }, decreaseSteps: 'Restar 500 pasos', increaseSteps: 'Sumar 500 pasos',
    editWeight: 'Editar peso', logWeight: 'Registrar peso', saveWeight: 'Guardar peso',
    add: 'Agregar', replace: 'Editar total', operation: 'Operación', total: 'Total del día',
    quantity: 'Cantidad', saveTotal: 'Guardar total', whole: 'Ingresá una cantidad entera dentro del límite.',
    previous: 'Último registro', undo: 'Deshacer', undoConflict: 'El día cambió. No se pudo deshacer el cambio sobre la nueva versión.',
    invalidWeight: 'Ingresá un peso válido en kg.',
    weightFailure: 'No se pudo confirmar el peso. Tu valor se conserva para reintentar.',
    conflict: 'Conflicto · Tu borrador se conserva.', unconfirmed: 'No confirmado · Tu borrador se conserva.',
    retry: 'Comprobar y reintentar', review: 'Revisar borrador', reviewTitle: 'Revisar cambios del día',
    stepsAndWater: 'Pasos y agua', savedAmount: 'Guardado: {value}', draftAmount: 'Tu borrador: {value}',
    reviewNotice: 'Sólo se aplicarán los valores que editaste. Los demás registros del día se conservarán.',
    applyReviewed: 'Aplicar valores revisados', keepDraft: 'Conservar borrador', discard: 'Descartar cambios',
  },
  records: {
    heading: 'Registros del día', count: { one: '{count} registro', other: '{count} registros' }, showAll: 'Ver todos los registros ({count})',
    showLess: 'Mostrar menos', returnToHistory: '← Volver a Tu actividad',
    empty: 'Todavía no hay comidas ni ejercicios.', detail: 'Detalle del registro',
    closeDetail: 'Cerrar detalle', workout: 'Ejercicio · {duration} min', detailTime: '{time} hs',
    edit: 'Editar', remove: 'Eliminar', cancel: 'Cancelar', distance: 'Distancia', pace: 'Ritmo',
    removedRecord: 'Este registro ya no está en este día.', removing: 'Eliminando…',
    removeMeal: '¿Eliminar comida?', removeWorkout: '¿Eliminar ejercicio?',
    removalFailed: 'No pudimos confirmar la eliminación. Intentá nuevamente.',
    removalConflict: 'Los registros se actualizaron. Revisá el registro antes de reintentar.',
    mealRemoved: 'Comida eliminada', photoCleanupAfterRemoval: 'Comida eliminada. La limpieza de la foto queda pendiente.',
    workoutRemoved: 'Ejercicio eliminado',
    mealConfirmation: 'Confirmación de comida', workoutConfirmation: 'Confirmación de ejercicio',
    mealSaved: 'Comida guardada', workoutSaved: 'Ejercicio guardado', aiEstimate: 'Estimación con IA',
    originalCategory: 'Categoría de la estimación original: {category}.', photoCleanup: 'La limpieza de la foto anterior queda pendiente.',
    open: 'Ver registro', close: 'Cerrar confirmación',
  },
} as const;

type MessageShape<T> = T extends string ? string : { [Key in keyof T]: MessageShape<T[Key]> };
type HomeMessages = MessageShape<typeof spanish>;

const english = {
  today: 'Today',
  activity: 'Your activity',
  blockedDay: 'Save or close the entry you’re editing before switching days. Your draft is kept.',
  returnToDraft: 'Return to the entry you’re editing',
  dateNavigation: {
    title: 'Home date', past: 'Past date', previousWeek: 'Previous week', nextWeek: 'Next week',
    open: 'Open monthly calendar', weekDays: 'Days of the week. Scroll horizontally if needed.',
    weekRange: 'Mon–Sun', future: 'Future date, unavailable',
    choose: 'Choose a date', close: 'Close calendar', previousMonth: 'Previous month', nextMonth: 'Next month',
    help: 'Use the arrow keys to move between dates, Home and End to move within the week, and Page Up and Page Down to change months. Press Enter or Space to select a date. Escape closes the calendar and keeps the current date.',
    blocked: 'The date stayed the same. Close the calendar, then save or close the entry you’re editing before choosing another date.',
    selected: 'Selected: {date}',
  },
  weekdays: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
  summaries: { day: 'Daily summary', week: 'Weekly summary', month: 'Monthly summary', year: 'Yearly summary' },
  energy: {
    intake: 'Calories consumed', expenditure: 'Estimated expenditure', total: 'Cumulative balance', summary: 'Energy summary',
    provisional: 'Provisional balance', balance: 'Energy balance', noEnergy: 'No energy data', withoutMeals: 'No meals logged',
    emptyHint: 'Log a meal to see your balance.',
    noData: 'No data', periodBasis: 'Based on the records available for this period.', dayBasis: 'Based on your records so far. The day may be incomplete.',
    average: 'Daily average: {value} kcal/day', comparison: 'Logged intake and estimated expenditure on the same scale',
    breakdown: 'View breakdown', scale: 'Comparison in kcal · same scale', basedOnLogs: 'Based on your records',
    basalOnly: 'Expenditure includes estimated basal metabolism. Log intake or activity before interpreting the day’s balance.',
    sameScale: 'Both bars use the same scale. The larger value fills the full width.',
    noIntake: 'No intake logged', bmr: 'BMR', steps: 'Steps', exercise: 'Workout',
    provisionalPrefix: 'Provisional balance based on the records available:',
    provisionalSuffix: 'Log your meals to interpret the day’s balance.',
    estimate: 'Estimated balance from the records available: {value} kcal.',
    days: { one: '{count} day with data.', other: '{count} days with data.' },
    mealCount: { one: '{count} meal', other: '{count} meals' },
    workoutCount: { one: '{count} workout', other: '{count} workouts' },
  },
  habits: {
    label: 'Habits', accessible: 'Water, steps and weight', water: 'Water', steps: 'Steps', weight: 'Weight',
    saving: 'Saving…', editing: 'Editing', saved: 'Saved',
    waterAmount: 'Water amount (ml)', editAmount: 'Edit amount', editWater: 'Edit water amount',
    decreaseWater: 'Subtract 250 ml of water', increaseWater: 'Add 250 ml of water',
    stepTotal: 'Total steps', editSteps: 'Edit steps', editStepTotal: 'Edit step total',
    stepCount: { one: '{count} step', other: '{count} steps' }, decreaseSteps: 'Subtract 500 steps', increaseSteps: 'Add 500 steps',
    editWeight: 'Edit weight', logWeight: 'Log weight', saveWeight: 'Save weight',
    add: 'Add', replace: 'Edit total', operation: 'Operation', total: 'Daily total',
    quantity: 'Amount', saveTotal: 'Save total', whole: 'Enter a whole number within the limit.',
    previous: 'Last logged', undo: 'Undo', undoConflict: 'The day changed. Undo could not be applied to the new version.',
    invalidWeight: 'Enter a valid weight in kg.',
    weightFailure: 'We couldn’t confirm the weight. Your value is still here so you can try again.',
    conflict: 'Changes conflict · Your draft is kept.', unconfirmed: 'Save unconfirmed · Your draft is kept.',
    retry: 'Check and try again', review: 'Review draft', reviewTitle: 'Review changes for this day',
    stepsAndWater: 'Steps and water', savedAmount: 'Saved: {value}', draftAmount: 'Your draft: {value}',
    reviewNotice: 'Only the values you edited will be applied. The other records for this day will be kept.',
    applyReviewed: 'Apply reviewed values', keepDraft: 'Keep draft', discard: 'Discard changes',
  },
  records: {
    heading: 'Daily records', count: { one: '{count} record', other: '{count} records' }, showAll: 'View all records ({count})',
    showLess: 'Show fewer', returnToHistory: '← Back to Your activity',
    empty: 'No meals or workouts logged yet.', detail: 'Record details',
    closeDetail: 'Close details', workout: 'Workout · {duration} min', detailTime: '{time}',
    edit: 'Edit', remove: 'Delete', cancel: 'Cancel', distance: 'Distance', pace: 'Pace',
    removedRecord: 'This record is no longer on this day.', removing: 'Deleting…',
    removeMeal: 'Delete meal?', removeWorkout: 'Delete workout?',
    removalFailed: 'We couldn’t confirm the deletion. Try again.',
    removalConflict: 'Your records changed. Review the record before trying again.',
    mealRemoved: 'Meal deleted', photoCleanupAfterRemoval: 'Meal deleted. Cleanup of its photo is still pending.',
    workoutRemoved: 'Workout deleted',
    mealConfirmation: 'Meal confirmation', workoutConfirmation: 'Workout confirmation',
    mealSaved: 'Meal saved', workoutSaved: 'Workout saved', aiEstimate: 'AI estimate',
    originalCategory: 'Original estimate category: {category}.', photoCleanup: 'Cleanup of the previous photo is still pending.',
    open: 'View record', close: 'Close confirmation',
  },
} as const satisfies HomeMessages;

export const home = { es: spanish, en: english } satisfies Catalog<HomeMessages>;

export const homeDateLocale = { es, en: enUS } satisfies Record<Language, typeof es>;

const datePatterns = {
  es: { full: "EEEE d 'de' MMMM 'de' yyyy", weekday: "EEEE d 'de' MMMM", month: "MMMM 'de' yyyy",
    short: 'd MMM yyyy', compact: 'd MMM', compactYear: 'd MMM yy', monthDay: "d 'de' MMMM" },
  en: { full: 'EEEE, MMMM d, yyyy', weekday: 'EEEE, MMMM d', month: 'MMMM yyyy',
    short: 'MMM d, yyyy', compact: 'MMM d', compactYear: 'MMM d, yy', monthDay: 'MMMM d' },
} as const;

export function formatHomeDate(language: Language, date: string, style: keyof typeof datePatterns.es) {
  return format(parseISO(date), datePatterns[language][style], { locale: homeDateLocale[language] });
}

export function formatHomeTime(language: Language, time: string) {
  if (language === 'es' || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) return time;
  return format(parseISO(`2000-01-01T${time}`), 'h:mm a', { locale: homeDateLocale[language] });
}
