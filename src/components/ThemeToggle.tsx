import { useState, useRef, useEffect } from 'react';
import { Sun, Moon, Desktop } from '@phosphor-icons/react';
import { common } from '../i18n/common.ts';
import type { Language } from '../i18n/language.ts';
import { useTheme } from './ThemeProvider';

export default function ThemeToggle({ language, startup = false }: {
  language?: Language;
  startup?: boolean;
} = {}) {
  const { theme, setTheme } = useTheme();
  const labels = common[language ?? 'es'].theme;
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const themes = [
    { value: 'light', label: labels.options.light, icon: Sun },
    { value: 'dark', label: labels.options.dark, icon: Moon },
    { value: 'system', label: labels.options.system, icon: Desktop },
  ] as const;

  const currentIcon = themes.find((t) => t.value === theme)?.icon || Desktop;
  const CurrentIcon = currentIcon;

  return (
    <div className="relative" ref={dropdownRef} onKeyDown={event => {
      if (event.key === 'Escape' && isOpen) {
        if (language) {
          event.preventDefault();
          event.stopPropagation();
        }
        setIsOpen(false);
        dropdownRef.current?.querySelector('button')?.focus(language ? { preventScroll: true } : undefined);
      }
    }}>
      <button
        type="button"
        aria-label={labels.change} aria-expanded={isOpen}
        onClick={() => setIsOpen(!isOpen)}
        className="appearance-trigger w-11 h-11 flex items-center justify-center"
        title={labels.change}
      >
        {startup ? <>
          <Sun size={20} className="lp-theme-light" aria-hidden="true" />
          <Moon size={20} className="lp-theme-dark" aria-hidden="true" />
        </> : <CurrentIcon size={20} aria-hidden="true" />}
      </button>

      {isOpen && (
        <div className="appearance-picker absolute right-0 mt-2 w-36 shadow-lg overflow-hidden z-50">
          {themes.map(({ value, label, icon: Icon }) => (
            <button
              type="button"
              key={value}
              onClick={() => {
                setTheme(value);
                setIsOpen(false);
                dropdownRef.current?.querySelector('button')?.focus(language ? { preventScroll: true } : undefined);
              }}
              aria-pressed={theme === value}
              className="w-full text-left px-4 py-2 text-sm flex items-center gap-2"
            >
              <Icon size={16} aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
