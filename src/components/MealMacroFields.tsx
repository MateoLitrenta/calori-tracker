import { useId } from 'react';
import type { Language } from '../i18n/language.ts';
import { mealMacrosCopy } from '../i18n/mealMacros.ts';
import { parseMealMacroDraft, type MealMacroDrafts } from '../lib/mealMacroDrafts.ts';
import { MEAL_MACRO_KEYS, type MealMacroKey } from '../lib/mealMacros.ts';
import './MealMacroFields.css';

export function MealMacroWriteNotice({ language, pending = false }: { language: Language; pending?: boolean }) {
  const copy = mealMacrosCopy[language];
  return <p className="meal-macro-write-notice" role="status">{pending ? copy.writePaused : copy.writeUnavailable}</p>;
}

interface FieldsProps {
  language: Language;
  drafts: MealMacroDrafts;
  onChange: (key: MealMacroKey, value: string) => void;
  disabled?: boolean;
  inputClassName?: string;
}

export function MealMacroFields({ language, drafts, onChange, disabled, inputClassName }: FieldsProps) {
  const id = useId();
  const copy = mealMacrosCopy[language];
  const hintId = id + '-portion';
  const invalidId = id + '-invalid';
  const invalid = MEAL_MACRO_KEYS.filter(key => Number.isNaN(parseMealMacroDraft(drafts[key] ?? '')));
  return <fieldset className="meal-macro-fields">
    <legend>{copy.title}</legend>
    <p id={hintId} className="meal-macro-portion">{copy.portionHint}</p>
    <div className="meal-macro-fields-grid">
      {MEAL_MACRO_KEYS.map(key => {
        const fieldId = id + '-' + key;
        const fieldInvalid = invalid.includes(key);
        return <div key={key} className="meal-macro-field">
          <label htmlFor={fieldId}>{copy.labels[key]} <span>({copy.unit})</span></label>
          <input id={fieldId} type="text" inputMode="decimal" autoComplete="off"
            value={drafts[key] ?? ''} onChange={event => onChange(key, event.target.value)}
            disabled={disabled} className={inputClassName} aria-invalid={fieldInvalid || undefined}
            aria-describedby={fieldInvalid ? hintId + ' ' + invalidId : hintId} />
        </div>;
      })}
    </div>
    {invalid.length > 0 ? <p className="meal-macro-validation" id={invalidId}>{copy.invalid}</p> : null}
  </fieldset>;
}
