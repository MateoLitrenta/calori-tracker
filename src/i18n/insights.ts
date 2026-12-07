import type { ChartPeriod } from '../utils/chartStats.ts';
import type { Catalog } from './language.ts';

type PeriodLabels = Record<ChartPeriod, string>;
type CountLabels = { one: string; other: string };
export const insightsPeriods = ['Semana', 'Mes', 'Año'] as const satisfies readonly ChartPeriod[];

interface InsightsMessages {
  period: { control: string; labels: PeriodLabels; summaryLabel: PeriodLabels; plotLabel: PeriodLabels };
  unit: { kcal: string; daily: string };
  empty: string;
  noMeals: string;
  noComparableBalance: string;
  days: CountLabels;
  mealDays: CountLabels;
  energyDays: CountLabels;
  stepDays: CountLabels;
  supplemental: string;
  activityOnlyDays: CountLabels;
  dailyBalance: string;
  metrics: { averageBalance: string; balance: string; intake: string; averageIntake: string; expenditure: string; expenditureWithoutMeals: string };
  summary: {
    heading: string; coverage: string; emptyCoverage: string; method: string; emptyInsight: string; insight: PeriodLabels;
    methodology: string; estimateDefinition: string; partialDay: string;
  };
  plot: {
    heading: string; reading: PeriodLabels; mealBasis: string; readingHint: string; legend: string;
    activityWithoutMeals: string; noEnergy: string; emptyHint: string; dateFuture: string; futureShort: string;
    bucketSummary: string; bucketFuture: string; axis: string; scrollHint: PeriodLabels;
    previousMonths: string; nextMonths: string; recordedMonths: string;
  };
  detail: { prompt: string; group: string; title: string; clear: string; clearLabel: string; emptyDay: string };
  futureRecord: { steps: CountLabels; water: string; weight: string };
  activity: { heading: string; steps: string; stepsUnit: string; noSteps: string; workoutExpense: string; workouts: string; mealStreak: string };
  comparison: { heading: string; current: string; previous: string; difference: string; inProgress: string; coverage: string };
}

export const insights = {
  es: {
    period: {
      control: 'Período', labels: { Semana: 'Semana', Mes: 'Mes', Año: 'Año' },
      summaryLabel: { Semana: 'Resumen de semana', Mes: 'Resumen de mes', Año: 'Resumen de año' },
      plotLabel: { Semana: 'Evolución de semana', Mes: 'Evolución de mes', Año: 'Evolución de año' },
    },
    unit: { kcal: 'kcal', daily: 'kcal/día' },
    empty: 'Sin datos', noMeals: 'Sin comidas registradas', noComparableBalance: 'Sin balance comparable',
    days: { one: '{count} día', other: '{count} días' },
    mealDays: { one: '{count} día con comidas', other: '{count} días con comidas' },
    energyDays: { one: '{count} día con datos energéticos', other: '{count} días con datos energéticos' },
    stepDays: { one: '{count} día con pasos', other: '{count} días con pasos' },
    supplemental: 'Gasto en todos los días con datos',
    activityOnlyDays: { one: '{count} día con actividad, sin comidas', other: '{count} días con actividad, sin comidas' },
    dailyBalance: 'Balance diario',
    metrics: {
      averageBalance: 'Balance promedio', balance: 'Balance', intake: 'Consumidas', averageIntake: 'Consumidas promedio',
      expenditure: 'Gasto comparable', expenditureWithoutMeals: 'Gasto sin comidas',
    },
    summary: {
      heading: 'Resumen del período', coverage: 'Las tres medias usan {days}.', emptyCoverage: 'Sin comidas registradas hasta hoy.',
      method: 'Cómo se calculan', emptyInsight: 'Hasta hoy no hay comidas registradas en este período para calcular el balance.',
      insight: {
        Semana: 'Esta semana tu balance promedio fue de {balance} · {category}.',
        Mes: 'Este mes tu balance promedio fue de {balance} · {category}.',
        Año: 'Este año tu balance promedio fue de {balance} · {category}.',
      },
      methodology: 'Consumidas, gasto comparable y balance usan los mismos días con comidas. El balance promedia la diferencia diaria entre consumo y gasto estimado. El redondeo puede producir pequeñas diferencias entre las cifras visibles.',
      estimateDefinition: 'El gasto estimado incluye TMB, pasos y ejercicio registrado. El gasto de todos los días con datos incluye además los días con actividad sin comidas. Se excluyen las fechas futuras.',
      partialDay: 'Los registros pueden ser parciales, especialmente durante el día de hoy.',
    },
    plot: {
      heading: 'Consumidas vs gasto', reading: { Semana: 'Valores diarios.', Mes: 'Promedios diarios en grupos del mes.', Año: 'Promedios diarios por mes.' },
      mealBasis: 'Base: días con comidas.', readingHint: 'Elegí un período para ver el detalle.', legend: 'Leyenda',
      activityWithoutMeals: 'Actividad sin comidas', noEnergy: 'Hasta hoy no hay comidas, pasos ni ejercicio registrados en este período.',
      emptyHint: 'Registrá comidas y actividad para ver tu evolución.', dateFuture: 'Fecha futura', futureShort: 'Fut.',
      bucketSummary: '{title}. {intakeLabel}: {intake}. {expenditureLabel}: {expenditure}. {balanceLabel}: {balance}. {category}.',
      bucketFuture: '{title}. Fecha futura.', axis: 'Balance debajo de cada período · {unit}',
      scrollHint: { Semana: 'Deslizá para ver todos los días.', Mes: 'Deslizá para ver todos los grupos del mes.', Año: '12 meses · Deslizá o usá las flechas.' },
      previousMonths: 'Ver meses anteriores', nextMonths: 'Ver meses siguientes', recordedMonths: 'Con datos de energía · {months}',
    },
    detail: {
      prompt: 'Elegí un período del gráfico para ver su detalle.', group: 'Detalle del gráfico', title: 'Detalle',
      clear: 'Quitar selección', clearLabel: 'Quitar selección del gráfico', emptyDay: 'Sin registros',
    },
    futureRecord: { steps: { one: '{count} paso', other: '{count} pasos' }, water: '{amount} ml de agua', weight: '{amount} kg' },
    activity: {
      heading: 'Actividad', steps: 'Pasos promedio', stepsUnit: 'pasos/día', noSteps: 'Sin pasos registrados',
      workoutExpense: 'Gasto en entrenamientos', workouts: 'Entrenamientos registrados', mealStreak: 'Racha de comidas',
    },
    comparison: {
      heading: 'Comparado con el período anterior', current: 'Actual · {range}', previous: 'Anterior · {range}',
      difference: 'Actual menos anterior.', inProgress: 'El período actual está en curso. El anterior abarca el calendario completo.',
      coverage: 'Cada período usa sus días con comidas registradas.',
    },
  },
  en: {
    period: {
      control: 'Period', labels: { Semana: 'Week', Mes: 'Month', Año: 'Year' },
      summaryLabel: { Semana: 'Weekly summary', Mes: 'Monthly summary', Año: 'Annual summary' },
      plotLabel: { Semana: 'Weekly trends', Mes: 'Monthly trends', Año: 'Annual trends' },
    },
    unit: { kcal: 'kcal', daily: 'kcal/day' },
    empty: 'No data', noMeals: 'No meals logged', noComparableBalance: 'No comparable balance',
    days: { one: '{count} day', other: '{count} days' },
    mealDays: { one: '{count} day with meals', other: '{count} days with meals' },
    energyDays: { one: '{count} day with energy data', other: '{count} days with energy data' },
    stepDays: { one: '{count} day with steps', other: '{count} days with steps' },
    supplemental: 'Expenditure across all days with data',
    activityOnlyDays: { one: '{count} day with activity and no meals', other: '{count} days with activity and no meals' },
    dailyBalance: 'Daily balance',
    metrics: {
      averageBalance: 'Average balance', balance: 'Balance', intake: 'Intake', averageIntake: 'Average intake',
      expenditure: 'Comparable expenditure', expenditureWithoutMeals: 'Expenditure without meals',
    },
    summary: {
      heading: 'Period summary', coverage: 'All three averages use {days}.', emptyCoverage: 'No meals logged so far.',
      method: 'How we calculate these figures', emptyInsight: 'No meals have been logged in this period, so there is no balance to calculate yet.',
      insight: {
        Semana: 'Your average balance this week was {balance} · {category}.',
        Mes: 'Your average balance this month was {balance} · {category}.',
        Año: 'Your average balance this year was {balance} · {category}.',
      },
      methodology: 'Intake, comparable expenditure, and balance all use the same days with logged meals. Balance is the average daily difference between intake and estimated expenditure. Rounding can cause small differences between the displayed figures.',
      estimateDefinition: 'Estimated expenditure includes basal metabolic rate, steps, and logged workouts. Expenditure across all days with data also includes days with activity and no logged meals. Future dates are excluded.',
      partialDay: 'Records may be incomplete, especially for today.',
    },
    plot: {
      heading: 'Intake vs. expenditure', reading: { Semana: 'Daily values.', Mes: 'Daily averages by group within the month.', Año: 'Daily averages by month.' },
      mealBasis: 'Based on days with meals.', readingHint: 'Select a period to see details.', legend: 'Legend',
      activityWithoutMeals: 'Activity without meals', noEnergy: 'No meals, steps, or workouts have been logged in this period so far.',
      emptyHint: 'Log meals and activity to see your progress.', dateFuture: 'Future date', futureShort: 'Fut.',
      bucketSummary: '{title}. {intakeLabel}: {intake}. {expenditureLabel}: {expenditure}. {balanceLabel}: {balance}. {category}.',
      bucketFuture: '{title}. Future date.', axis: 'Balance below each period · {unit}',
      scrollHint: { Semana: 'Swipe to see all days.', Mes: 'Swipe to see all groups in the month.', Año: '12 months · Swipe or use the arrows.' },
      previousMonths: 'View previous months', nextMonths: 'View next months', recordedMonths: 'With energy data · {months}',
    },
    detail: {
      prompt: 'Select a period on the chart to see its details.', group: 'Chart details', title: 'Details',
      clear: 'Clear selection', clearLabel: 'Clear chart selection', emptyDay: 'No records',
    },
    futureRecord: { steps: { one: '{count} step', other: '{count} steps' }, water: '{amount} ml of water', weight: '{amount} kg' },
    activity: {
      heading: 'Activity', steps: 'Average steps', stepsUnit: 'steps/day', noSteps: 'No steps logged',
      workoutExpense: 'Workout expenditure', workouts: 'Workouts logged', mealStreak: 'Meal logging streak',
    },
    comparison: {
      heading: 'Compared with the previous period', current: 'Current · {range}', previous: 'Previous · {range}',
      difference: 'Current minus previous.', inProgress: 'The current period is still in progress. The previous period covers its full calendar range.',
      coverage: 'Each period uses its own days with logged meals.',
    },
  },
} as const satisfies Catalog<InsightsMessages>;
