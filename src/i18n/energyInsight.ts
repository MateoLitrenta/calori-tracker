import { formatNumber, type Language } from './language.ts';
import { insightPolicy, type EnergyInsight } from '../utils/energyInsight.ts';

export function energyMessage(lang: Language, { reason, difference, coverage: c }: EnergyInsight) {
  const en = lang === 'en';
  if (reason === 'missing') return en ? 'No food logged.' : 'Sin comidas registradas.';
  if (!c.closed) return en ? 'Today is still open. Goal color pending.' : 'Hoy sigue en curso. Color de meta pendiente.';
  if (reason === 'aligned') return en
    ? `Color · average on target · ${c.goals}/${c.closed} completed ${c.closed === 1 ? 'day' : 'days'}`
    : `Color · media en meta · ${c.goals}/${c.closed} ${c.closed === 1 ? 'día cerrado' : 'días cerrados'}`;
  const scope = en ? `Goal color · ${c.goals}/${c.closed} completed ${c.closed === 1 ? 'day' : 'days'}`
    : `Color según meta · ${c.goals}/${c.closed} ${c.closed === 1 ? 'día cerrado' : 'días cerrados'}`;
  const status = () => {
    switch (reason) {
      case 'unknown': return en ? 'Missing calories' : 'Faltan calorías';
      case 'activity': return en ? 'Incomplete activity data' : 'Actividad incompleta';
      case 'pending': return en ? 'Pending sync' : 'Sin confirmar';
      case 'single': case 'partial': return en ? 'Low intake, possibly incomplete' : 'Consumo bajo, posiblemente parcial';
      case 'ongoing': return en ? 'Only today logged' : 'Solo hay comidas de hoy';
      case 'sparse': return en ? 'Low coverage' : 'Cobertura insuficiente';
      case 'noTarget': return en ? 'No verified goal' : 'Sin meta verificable';
      case 'variable': return en ? 'Offsetting extremes' : 'Extremos compensados';
      default: {
        const gap = (difference! > 0 ? '+' : '−') + formatNumber(lang, Math.round(Math.abs(difference!)));
        const level = reason === 'moderate' ? (en ? 'Moderate gap' : 'Desvío moderado')
          : (en ? 'Large gap' : 'Desvío considerable');
        return `${level} ${gap} ${en ? 'kcal/day' : 'kcal/día'}`;
      }
    }
  };
  return `${scope} · ${status()}`;
}

export function foodCoverage(lang: Language, {coverage: c}: EnergyInsight) {
  if (c.todayComparable) return lang === 'en' ? `Balance incl. today · meals ${c.food}/${c.elapsed}`
    : `Balance con hoy · comidas ${c.food}/${c.elapsed}`;
  return lang === 'en' ? `Meals logged on ${c.food} of ${c.elapsed} ${c.elapsed === 1 ? 'day' : 'days'}`
    : `${c.food} de ${c.elapsed} ${c.elapsed === 1 ? 'día' : 'días'} con comidas registradas`;
}

export function goalDetails(lang: Language, {coverage: c, goalIntake, target, percent}: EnergyInsight) {
  const en = lang === 'en';
  const { alignedPercent: a, moderatePercent: m, minimumCoverage, lowIntakeRatio, lowDayShare } = insightPolicy;
  const kcal = (v: number) => formatNumber(lang, Math.round(v));
  const gap = percent === null ? '' : formatNumber(lang, percent, {maximumFractionDigits: 2});
  return [
    en ? `Balance uses ${c.valid} comparable days, including today when available. Meals logged · ${c.meals}.`
      : `El balance usa los días comparables (${c.valid}), incluido hoy si hay datos suficientes. Comidas registradas · ${c.meals}.`,
    en ? `Color compares average intake with verified goals on the same completed days. Days within ±${a}% · ${c.within}.`
      : `El color compara el consumo promedio con las metas verificadas de los mismos días cerrados. Días dentro de ±${a}% · ${c.within}.`,
    goalIntake !== null && target !== null && (en
      ? `Intake ${kcal(goalIntake)} vs goal ${kcal(target)} kcal/day · gap ≈ ${gap}%.`
      : `Consumo ${kcal(goalIntake)} frente a meta ${kcal(target)} kcal/día · desviación ≈ ${gap}%.`),
    en ? `Completed days without meals · ${c.missing}. Pending · ${c.pending}. Missing calories · ${c.unknown}. Incomplete activity · ${c.activity}. No verified goal · ${c.withoutGoal}.`
      : `Días cerrados sin comidas · ${c.missing}. Pendientes · ${c.pending}. Faltan calorías · ${c.unknown}. Actividad incompleta · ${c.activity}. Sin meta verificada · ${c.withoutGoal}.`,
    c.low > 0 && (en ? `Low days included · ${c.low}, including ${c.zero} at zero.`
      : `Días de consumo bajo incluidos · ${c.low}, de los cuales ${c.zero} con cero registrado.`),
    en ? `Gap up to ${a}% on target, up to ${m}% moderate, then large. Neutral below ${minimumCoverage*100}% coverage, for opposing gaps over ${m}% or if at least ${lowDayShare*100}% of assessed days are at or below ${lowIntakeRatio*100}% of goal. Display only.`
      : `Hasta ${a}% de desviación, alineado. Hasta ${m}%, diferencia moderada. Por encima, considerable. Neutral con menos del ${minimumCoverage*100}% de cobertura, desvíos opuestos superiores al ${m}% o si al menos el ${lowDayShare*100}% de los días evaluados no supera el ${lowIntakeRatio*100}% de su meta. Criterio visual.`,
  ].filter(Boolean).join(' ');
}
