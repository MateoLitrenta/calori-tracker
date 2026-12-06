import type { KeyboardEvent } from 'react';
import CaloriGlassLens from './CaloriGlassLens';
import './CaloriGlassSelector.css';

interface CaloriGlassSelectorProps<T extends string> {
  label: string;
  className?: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}

export default function CaloriGlassSelector<T extends string>({
  label, className = '', options, value, onChange,
}: CaloriGlassSelectorProps<T>) {
  function moveFocus(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const last = options.length - 1;
    let next: number;
    switch (event.key) {
      case 'ArrowLeft':
      case 'ArrowUp': next = index === 0 ? last : index - 1; break;
      case 'ArrowRight':
      case 'ArrowDown': next = index === last ? 0 : index + 1; break;
      case 'Home': next = 0; break;
      case 'End': next = last; break;
      default: return;
    }
    event.preventDefault();
    event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="radio"]')[next]?.focus();
    if (options[next].value !== value) onChange(options[next].value);
  }

  return (
    <div role="radiogroup" aria-label={label} className={`calori-glass-selector ${className}`} data-glass-host="">
      <CaloriGlassLens value={value} />
      {options.map((option, index) => {
        const selected = option.value === value;
        return (
          <button key={option.value} type="button" role="radio" aria-checked={selected}
            tabIndex={selected ? 0 : -1} onClick={() => onChange(option.value)}
            onKeyDown={event => moveFocus(event, index)}>
            {selected && <span aria-hidden="true" data-glass-highlight="" />}
            <span className="calori-glass-label">{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}
