import { formatNumber, type Language } from './language.ts';
import { insightPolicy, type EnergyInsight } from '../utils/energyInsight.ts';

export function energyMessage(lang: Language, insight: EnergyInsight) {
  const en = lang === 'en';
  const { reason, difference, coverage: c } = insight;
  switch (reason) {
    case 'missing': return en ? 'No food logged.' : 'Sin comidas registradas.';
    case 'unknown': return en ? 'Some meals lack calories. Only complete days count.'
      : 'Faltan calorías de comidas. Solo se promedian días completos.';
    case 'activity': return en ? 'Some activity data is incomplete.' : 'Faltan datos de actividad para calcular el balance.';
    case 'pending': return en ? 'Changes awaiting confirmation.' : 'Hay cambios sin confirmar.';
    case 'partial': return en ? 'Your balance may be incomplete.' : 'Tu balance podría estar incompleto.';
    case 'single': return en ? 'One meal per logged day. Your balance may be incomplete.'
      : 'Una sola comida por día con datos. Tu balance podría estar incompleto.';
    case 'ongoing': return en ? 'Today is still in progress. The average may change.'
      : 'Hoy sigue en curso. El promedio puede cambiar.';
    case 'sparse': return en ? 'Too few days to assess your goal.' : 'Hay pocos días para evaluar tu meta.';
    case 'noTarget': return en ? 'No verifiable goal for the full interval.' : 'Sin meta verificable para todo el tramo.';
    case 'variable': return en ? 'Large daily differences offset each other.' : 'Hay diferencias diarias grandes que se compensan.';
    case 'aligned': return en ? 'Average intake matched your goal.' + (c.within < c.valid ? ' Some days differed.' : '')
      : 'Consumo promedio alineado con tu meta.' + (c.within < c.valid ? ' Hubo días fuera del rango.' : '');
    default: {
      const amount = formatNumber(lang, Math.round(Math.abs(difference!)));
      const level = reason === 'moderate' ? (en ? 'Moderate' : 'Moderada') : (en ? 'Large' : 'Considerable');
      return en ? `${level} gap · ${amount} kcal/day ${difference! > 0 ? 'above' : 'below'} target.`
        : `Diferencia ${level.toLowerCase()} · ${amount} kcal/día ${difference! > 0 ? 'por encima' : 'por debajo'} de tu meta.`;
    }
  }
}

export function foodCoverage(lang: Language, {coverage: c}: EnergyInsight) {
  return lang === 'en' ? `Meals logged on ${c.food} of ${c.elapsed} ${c.elapsed === 1 ? 'day' : 'days'}`
    : `${c.food} de ${c.elapsed} ${c.elapsed === 1 ? 'día' : 'días'} con comidas registradas`;
}

export function goalDetails(lang: Language, {coverage: c, target, percent}: EnergyInsight) {
  const en = lang === 'en';
  const { alignedPercent: a, moderatePercent: m, minimumCoverage, lowIntakeRatio } = insightPolicy;
  const targetText = target === null ? '' : (en ? 'Mean goal' : 'Meta promedio') +
    ` · ${formatNumber(lang, Math.round(target))} kcal · ${en ? 'gap' : 'desviación'} ≈ ${formatNumber(lang, percent!, {maximumFractionDigits: 2})}%`;
  const counts = en
    ? `Meals · ${c.meals}. Days with energy data · ${c.energy}. Comparable days · ${c.valid}. With verified goal · ${c.goals}. Within ±${a}% · ${c.within}.`
    : `Comidas · ${c.meals}. Días con energía · ${c.energy}. Comparables · ${c.valid}. Con meta verificada · ${c.goals}. Dentro de ±${a}% · ${c.within}.`;
  const quality = en ? `Zero intake days · ${c.zero}. Days with missing calories · ${c.unknown}.`
    : `Días con cero registrado · ${c.zero}. Días con calorías desconocidas · ${c.unknown}.`;
  return [counts, c.zero || c.unknown ? quality : '', targetText, en
    ? `Average gap up to ${a}% is aligned, up to ${m}% moderate, then large. Neutral with missing evidence, open days with food, offsetting extremes, coverage below ${minimumCoverage*100}% or intake at or below ${lowIntakeRatio*100}% of goal (or expenditure without a goal). Display criteria only.`
    : `Desviación media de hasta ${a}% alineada, hasta ${m}% moderada y luego considerable. Tono neutro si faltan datos, hoy tiene comidas, se compensan extremos, la cobertura es menor al ${minimumCoverage*100}% o algún consumo no supera el ${lowIntakeRatio*100}% de la meta (del gasto si falta meta). Son criterios visuales.`,
  ].filter(Boolean).join(' ');
}
