import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { List } from '@phosphor-icons/react';
import LanguageSelector from '../i18n/LanguageSelector';
import { landing } from '../i18n/landing.ts';
import { isLanguageStorageChange, readLanguageSettings, type Language } from '../i18n/language.ts';
import { useLanguage } from '../i18n/languageContext.ts';
import { landingAnchorTop, type AnchorBounds } from '../utils/landingAnchor';
import './LandingNavigation.css';

const sections = ['registro', 'coach', 'entrenamiento', 'objetivos', 'evolucion', 'planes', 'preguntas'] as const;
const anchorGap = 12;
type SectionId = typeof sections[number];

type ReadingPosition = {
  language: Language;
  anchor: HTMLElement;
} & ({ alignSection: true } | { alignSection: false; top: number });

function landingViewport(header: HTMLElement) {
  const style = window.getComputedStyle(header);
  const inset = Number.parseFloat(style.insetBlockStart || style.top) || 0;
  const top = Math.max(0, inset) + header.getBoundingClientRect().height + anchorGap;
  return { top, bottom: Math.max(top + 1, window.innerHeight - anchorGap) };
}

function sectionHeading(target: HTMLElement) {
  const heading = document.getElementById(target.getAttribute('aria-labelledby') ?? '');
  const label = heading?.previousElementSibling;
  return label?.classList.contains('lp-section-label') ? label : heading ?? target;
}

function sectionBounds(target: HTMLElement, heading = sectionHeading(target)): AnchorBounds {
  const rect = target.getBoundingClientRect();
  const padding = window.getComputedStyle(target);
  const top = window.scrollY + rect.top + (parseFloat(padding.paddingTop) || 0);
  const bottom = window.scrollY + rect.bottom - (parseFloat(padding.paddingBottom) || 0);
  return { top, bottom: Math.max(top, bottom), heading: window.scrollY + heading.getBoundingClientRect().top };
}

function visibleAtReadingLine(elements: Iterable<HTMLElement>, top: number, bottom: number) {
  const line = top + (bottom - top) / 3;
  let closest: HTMLElement | undefined;
  let distance = Infinity;
  for (const element of elements) {
    const rect = element.getBoundingClientRect();
    if (rect.height <= 0 || rect.bottom <= top || rect.top >= bottom) continue;
    const gap = Math.max(0, rect.top - line, line - rect.bottom);
    if (gap < distance) {
      closest = element;
      distance = gap;
    }
  }
  return closest;
}

function SectionLinks({ active, labels }: { active?: SectionId; labels: Readonly<Record<SectionId, string>> }) {
  return <ul className="lp-section-links">{sections.map(id => (
    <li key={id}><a href={`#${id}`} aria-current={active === id ? 'location' : undefined}>{labels[id]}</a></li>
  ))}</ul>;
}

export default function LandingNavigation({ brand, actions, mobileLogin, mobileRegister }: {
  brand: ReactNode;
  actions: ReactNode;
  mobileLogin: ReactNode;
  mobileRegister?: ReactNode;
}) {
  const { language, preference } = useLanguage();
  const copy = landing[language].nav;
  const headerRef = useRef<HTMLElement>(null);
  const menuRef = useRef<HTMLDetailsElement>(null);
  const [active, setActive] = useState<SectionId>();
  const lastArrival = useRef<HTMLElement | null>(null);
  const readingPosition = useRef<ReadingPosition | null>(null);

  const rememberPosition = useCallback(() => {
    readingPosition.current = null;
    const header = headerRef.current;
    const page = header?.closest('.landing-page');
    if (!header || !page || window.scrollY <= 0) return;
    const { top, bottom } = landingViewport(header);
    const arrival = lastArrival.current;
    if (arrival && window.location.hash === `#${arrival.id}`) {
      const destination = landingAnchorTop(sectionBounds(arrival), top, bottom);
      const scrollLimit = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
      if (Math.abs(window.scrollY - Math.min(destination, scrollLimit)) <= 2) {
        readingPosition.current = { anchor: arrival, language, alignSection: true };
        return;
      }
    }

    const section = visibleAtReadingLine(page.querySelectorAll<HTMLElement>('main section, .lp-footer'), top, bottom);
    if (!section) return;
    const disclosure = visibleAtReadingLine(section.querySelectorAll<HTMLElement>('details[open] > summary, details[open] > p'), top, bottom);
    const block = disclosure ?? visibleAtReadingLine(
      section.querySelectorAll<HTMLElement>('h1, h2, h3, p, dt, dd, figure, figcaption, summary'), top, bottom,
    );
    const anchor = block ?? section;
    readingPosition.current = { anchor, top: anchor.getBoundingClientRect().top, language, alignSection: false };
  }, [language]);

  useLayoutEffect(() => {
    const position = readingPosition.current;
    readingPosition.current = null;
    if (!position || position.language === language || !position.anchor.isConnected) return;
    if (position.alignSection) {
      const header = headerRef.current;
      if (!header) return;
      const { top, bottom } = landingViewport(header);
      window.scrollTo({ top: landingAnchorTop(sectionBounds(position.anchor), top, bottom), behavior: 'instant' });
      return;
    }
    const shift = position.anchor.getBoundingClientRect().top - position.top;
    if (shift) window.scrollBy({ top: shift, behavior: 'instant' });
  }, [language, preference]);

  useEffect(() => {
    const rememberStoragePosition = (event: StorageEvent) => {
      if (isLanguageStorageChange(event) && readLanguageSettings().language !== language) rememberPosition();
    };
    if (preference === 'auto') window.addEventListener('languagechange', rememberPosition, true);
    window.addEventListener('storage', rememberStoragePosition, true);
    return () => {
      window.removeEventListener('languagechange', rememberPosition, true);
      window.removeEventListener('storage', rememberStoragePosition, true);
    };
  }, [language, preference, rememberPosition]);

  useEffect(() => {
    const header = headerRef.current;
    const page = header?.closest<HTMLElement>('.landing-page');
    const menu = menuRef.current;
    if (!header || !page || !menu) return;

    const targets = sections.flatMap(id => {
      const target = document.getElementById(id);
      if (!target || !page.contains(target)) return [];
      return [{ id, target, heading: sectionHeading(target) }];
    });
    let viewportTop = 0;
    let viewportBottom = 0;
    let bounds = new Map<SectionId, AnchorBounds>();
    let sizeChanged = true;
    let scrollFrame = 0;
    let historyFrame = 0;

    const measure = () => {
      const viewport = landingViewport(header);
      viewportTop = viewport.top;
      viewportBottom = viewport.bottom;
      page.style.setProperty('--lp-anchor-offset', `${viewportTop}px`);
      bounds = new Map(targets.map(({ id, target, heading }) => [id, sectionBounds(target, heading)]));
      sizeChanged = false;
    };

    const updateActive = () => {
      scrollFrame = 0;
      if (sizeChanged) measure();
      const start = window.scrollY + viewportTop;
      const end = window.scrollY + viewportBottom;
      const readingLine = (start + end) / 2;
      let closest: SectionId | undefined;
      let distance = Infinity;
      for (const [id, section] of bounds) {
        if (section.bottom <= start || section.top >= end) continue;
        const gap = Math.max(0, section.top - readingLine, readingLine - section.bottom);
        if (gap < distance) {
          closest = id;
          distance = gap;
        }
      }
      setActive(closest);
    };

    const scheduleActive = () => {
      if (!scrollFrame) scrollFrame = window.requestAnimationFrame(updateActive);
    };
    const scheduleMeasure = () => {
      sizeChanged = true;
      scheduleActive();
    };
    const isTarget = (hash: string) => targets.find(({ id }) => `#${id}` === hash);
    const navigate = (entry: typeof targets[number], behavior: ScrollBehavior, focus: boolean) => {
      measure();
      const section = bounds.get(entry.id);
      if (!section) return;
      if (focus) entry.target.focus({ preventScroll: true });
      lastArrival.current = entry.target;
      window.scrollTo({ top: landingAnchorTop(section, viewportTop, viewportBottom), behavior });
      scheduleActive();
    };
    const onHistory = () => {
      window.cancelAnimationFrame(historyFrame);
      historyFrame = window.requestAnimationFrame(() => {
        if (window.location.pathname !== '/') return;
        const entry = isTarget(window.location.hash);
        if (entry) {
          menu.open = false;
          navigate(entry, 'instant', false);
        } else {
          lastArrival.current = null;
          scheduleActive();
        }
      });
    };
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      if (!(event.target instanceof Element)) return;
      const anchor = event.target.closest<HTMLAnchorElement>('a[href^="#"]');
      if (event.target.closest('main')) lastArrival.current = null;
      if (!anchor || anchor.hasAttribute('download') || (anchor.target && anchor.target !== '_self')) return;
      const hash = anchor.getAttribute('href') ?? '';
      const entry = isTarget(hash);
      if (!entry) return;
      event.preventDefault();
      menu.open = false;
      if (window.location.hash !== hash) window.history.pushState(window.history.state, '', hash);
      const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      navigate(entry, reduceMotion ? 'instant' : 'smooth', true);
    };
    const closeFromOutside = (event: PointerEvent) => {
      if (menu.open && event.target instanceof Node && !menu.contains(event.target)) menu.open = false;
    };
    const closeWithEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || !menu.open) return;
      event.preventDefault();
      menu.open = false;
      menu.querySelector('summary')?.focus({ preventScroll: true });
    };

    page.addEventListener('click', onClick);
    document.addEventListener('pointerdown', closeFromOutside);
    window.addEventListener('keydown', closeWithEscape);
    window.addEventListener('scroll', scheduleActive, { passive: true });
    window.addEventListener('resize', scheduleMeasure);
    window.addEventListener('hashchange', onHistory);
    window.addEventListener('popstate', onHistory);
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(scheduleMeasure) : undefined;
    observer?.observe(page);
    observer?.observe(header);
    for (const { target } of targets) observer?.observe(target);
    if (window.location.hash) onHistory();
    else scheduleActive();

    return () => {
      page.removeEventListener('click', onClick);
      document.removeEventListener('pointerdown', closeFromOutside);
      window.removeEventListener('keydown', closeWithEscape);
      window.removeEventListener('scroll', scheduleActive);
      window.removeEventListener('resize', scheduleMeasure);
      window.removeEventListener('hashchange', onHistory);
      window.removeEventListener('popstate', onHistory);
      observer?.disconnect();
      window.cancelAnimationFrame(scrollFrame);
      window.cancelAnimationFrame(historyFrame);
      page.style.removeProperty('--lp-anchor-offset');
    };
  }, []);

  return <header ref={headerRef} className="lp-header lp-container" data-landing-navigation="">
    {brand}
    <nav className="lp-desktop-nav" aria-label={copy.sectionsLabel}><SectionLinks active={active} labels={copy.sections} /></nav>
    <div className="lp-header-actions">
      {actions}
      <LanguageSelector beforeChange={rememberPosition} />
      <details ref={menuRef} className="lp-mobile-menu">
        <summary aria-label={copy.sectionsLabel}><List size={22} aria-hidden="true" /></summary>
        <nav className="lp-mobile-links" aria-label={copy.mobileLabel}>
          <SectionLinks active={active} labels={copy.sections} />
          {mobileLogin}
          {mobileRegister}
        </nav>
      </details>
    </div>
  </header>;
}
