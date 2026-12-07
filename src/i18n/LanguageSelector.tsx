import { useEffect, useId, useRef, useState } from 'react';
import { Check, Globe } from '@phosphor-icons/react';
import { common } from './common.ts';
import { useLanguage } from './languageContext.ts';
import './LanguageSelector.css';

const options = ['auto', 'es', 'en'] as const;

export default function LanguageSelector({ beforeChange, showPreference = false }: {
  beforeChange?: () => void;
  showPreference?: boolean;
} = {}) {
  const { language, preference, setPreference } = useLanguage();
  const labels = common[language].language;
  const currentLabel = preference === 'auto'
    ? `${labels.options.auto} · ${labels.options[language]}`
    : labels.options[preference];
  const [open, setOpen] = useState(false);
  const picker = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const choicesId = useId();

  useEffect(() => {
    if (!open) return;
    const closeFromOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !picker.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', closeFromOutside);
    return () => document.removeEventListener('pointerdown', closeFromOutside);
  }, [open]);

  const closeAndFocus = () => {
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  };

  return <div className="language-selector" data-show-preference={showPreference || undefined} ref={picker} onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
  }} onKeyDown={event => {
    if (event.key !== 'Escape' || !open) return;
    event.preventDefault();
    event.stopPropagation();
    closeAndFocus();
  }}>
    <button type="button" ref={trigger} className="appearance-trigger language-trigger"
      aria-label={showPreference ? `${labels.change} (${currentLabel})` : labels.change} title={labels.change} aria-expanded={open} aria-controls={open ? choicesId : undefined}
      onClick={() => setOpen(value => !value)}>
      <Globe size={20} aria-hidden="true" />
      {showPreference && <span>{currentLabel}</span>}
    </button>
    {open && <div id={choicesId} role="group" aria-label={labels.change} className="appearance-picker language-options">
      {options.map(option => <button key={option} type="button" aria-pressed={option === preference}
        lang={option === 'auto' ? undefined : option} onClick={() => {
          if (option !== preference) {
            beforeChange?.();
            setPreference(option);
          }
          closeAndFocus();
        }}>
        {labels.options[option]}
        {option === preference && <Check size={15} aria-hidden="true" />}
      </button>)}
    </div>}
  </div>;
}
