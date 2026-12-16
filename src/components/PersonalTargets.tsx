import { useState } from 'react';
import type { UserProfile } from '../types';
import { keys, macroWarning, parseTargets, targetsOn, targetMax, type Targets, type TargetKey } from '../utils/personalTargets.ts';
import { calculateDailyCalorieTarget, formatDateStr, getCaloriesIngested } from '../utils/helpers.ts';
import { summarizeMealMacros } from '../lib/mealMacros.ts';
import './PersonalTargets.css';

const labels = {
  es: ['Calorías', 'Proteínas', 'Carbohidratos', 'Grasas', 'Peso objetivo', 'Agua', 'Pasos'],
  en: ['Calories', 'Protein', 'Carbohydrates', 'Fat', 'Target weight', 'Water', 'Steps'],
};
const units = ['kcal','g','g','g','kg','ml',''];
type Props = { profile: UserProfile; language: 'es' | 'en'; save: (version: number, values: Targets, day: string) => Promise<void> };

export default function PersonalTargets({ profile, language, save }: Props) {
  const en = language === 'en';
  const today = formatDateStr(new Date());
  const record = profile.records[today];
  const revisions = profile.targetHistory;
  const version = revisions?.[0]?.version ?? 0;
  const current = targetsOn(revisions,today);
  const automatic = calculateDailyCalorieTarget({ ...profile, targetHistory: [] },record);
  const [draft,setDraft] = useState<{ version: number; day: string; fields: Partial<Record<TargetKey,string>> }>();
  const [status,setStatus] = useState<'saving' | 'saved' | 'error'>();
  const values = draft ? parseTargets(Object.fromEntries(Object.entries(draft.fields)
    .filter(([,value]) => value !== '').map(([k,v]) => [k,Number(v?.replace(',','.'))]))) : current;
  const kcal = values?.calories ?? automatic;
  const stale = draft && (draft.version !== version || draft.day !== today);
  const busy = status === 'saving';
  const macros = summarizeMealMacros(record?.meals ?? []);
  const progress = { calories: record?.meals.length ? Math.round(getCaloriesIngested(record)) : null,
    weight: record?.weight, water: record?.water || null, steps: record?.steps || null,
    ...Object.fromEntries(Object.entries(macros.nutrients).map(([k,v]) => [k,v.grams === null ? null :
      v.grams + (v.knownMeals < macros.mealCount ? '*' : '')])) } as Partial<Record<TargetKey,number|string|null>>;
  return <details className="personal-targets">
    <summary>{en ? 'Personal targets' : 'Objetivos personales'} <span>{kcal} kcal · {values?.calories ? 'Manual' : 'Auto'}</span></summary>
    <p>{en ? 'Today · Logged / target. Blank fields have no target. Calories default to your estimated daily goal.'
      : 'Hoy · Registro / meta. Dejá en blanco lo que no quieras fijar. Las calorías vuelven al cálculo automático.'}</p>
    <form onSubmit={async event => {
      event.preventDefault();
      if (!values || !draft || busy || stale || draft.day !== formatDateStr(new Date())) return;
      setStatus('saving');
      try { await save(draft.version,values,draft.day); setDraft(undefined); setStatus('saved'); }
      catch { setStatus('error'); }
    }}>
      <div className="personal-grid">{keys.map((key,i) => <label key={key}>
        <span>{labels[language][i]} {units[i]}</span>
        {draft ? <input inputMode="decimal" autoComplete="off" disabled={busy}
          placeholder={key === 'calories' ? 'Auto · ' + automatic : en ? 'Not set' : 'Sin configurar'}
          value={draft.fields[key] ?? ''} onChange={e => setDraft({ ...draft, fields: { ...draft.fields, [key]: e.target.value } })}
          pattern={key.endsWith('G') || key === 'weight' ? '[0-9]+([.,][0-9])?' : '[0-9]+'}
          title={(en ? 'Positive value up to ' : 'Valor positivo hasta ') + targetMax[key]} />
          : <strong>{progress[key] ?? '—'} / {key === 'calories' ? kcal : current[key] ?? (en ? 'Not set' : 'Sin configurar')}</strong>}
      </label>)}</div>
      {!draft && Object.values(macros.nutrients).some(v => v.knownMeals && v.knownMeals < macros.mealCount) &&
        <p>{en ? '* Partial meal data' : '* Datos parciales de comidas'}</p>}
      {values && macroWarning(values,kcal) && <p role="alert">{en ?
        'Check your targets. Macros at 4/4/9 kcal per gram do not match your calorie target.' :
        'Revisá tus metas. Los macros a 4/4/9 kcal por gramo no coinciden con el objetivo calórico.'}</p>}
      {!values && <p role="alert">{en ? 'Check positive values and precision.' : 'Revisá los valores positivos y los decimales.'}</p>}
      {(stale || status === 'error') && <p role="alert">{en ? 'Save unavailable. Reload before editing again.' :
        'No se puede guardar. Actualizá la pantalla antes de volver a editar.'}</p>}
      {!revisions ? <p>{en ? 'Custom settings unavailable.' : 'Personalización no disponible.'}</p> :
        draft ? <div className="personal-actions">
          <button disabled={busy || stale || !values} className="profile-button profile-button-primary" type="submit">{en ? 'Save from today' : 'Guardar desde hoy'}</button>
          <button disabled={busy} type="button" className="profile-button profile-button-neutral" onClick={() => setDraft({...draft,fields:{}})}>{en ? 'Reset fields' : 'Restablecer campos'}</button>
          <button disabled={busy} type="button" className="profile-button profile-button-neutral" onClick={() => { setDraft(undefined); setStatus(undefined); }}>{en ? 'Cancel' : 'Cancelar'}</button>
        </div> : <button type="button" className="profile-button profile-button-neutral" onClick={() => {
          setStatus(undefined); setDraft({version,day:today,fields:Object.fromEntries(Object.entries(current).map(([k,v])=>[k,String(v)]))});
        }}>{en ? 'Edit targets' : 'Editar objetivos'}</button>}
      {status === 'saved' && <p role="status">{en ? 'Targets saved' : 'Objetivos guardados'}</p>}
    </form>
    <p>{en ? 'Set weekly training frequency in Coach → My goals → New goal.' :
      'Configurá la frecuencia semanal de entrenamiento en Coach → Mis objetivos → Nuevo objetivo.'}</p>
  </details>;
}
