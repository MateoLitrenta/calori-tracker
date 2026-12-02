import { useEffect, useRef, useState, type ReactNode } from 'react';
import { List } from '@phosphor-icons/react';
import { landingAnchorTop, type AnchorBounds } from '../utils/landingAnchor';
import './LandingNavigation.css';

const sections = [
  { id: 'registro', label: 'Registro' },
  { id: 'coach', label: 'Coach' },
  { id: 'entrenamiento', label: 'Entrenamiento' },
  { id: 'objetivos', label: 'Objetivos' },
  { id: 'evolucion', label: 'Evolución' },
  { id: 'preguntas', label: 'Preguntas' },
] as const;
const anchorGap = 12;
type SectionId = typeof sections[number]['id'];

function SectionLinks({ active }: { active?: SectionId }) {
  return <ul className="lp-section-links">{sections.map(({ id, label }) => (
    <li key={id}><a href={`#${id}`} aria-current={active === id ? 'location' : undefined}>{label}</a></li>
  ))}</ul>;
}

export default function LandingNavigation({ brand, actions, mobileLogin }: {
  brand: ReactNode;
  actions: ReactNode;
  mobileLogin: ReactNode;
}) {
  const headerRef = useRef<HTMLElement>(null);
  const menuRef = useRef<HTMLDetailsElement>(null);
  const [active, setActive] = useState<SectionId>();

  useEffect(() => {
    const header = headerRef.current;
    const page = header?.closest<HTMLElement>('.landing-page');
    const menu = menuRef.current;
    if (!header || !page || !menu) return;

    const targets = sections.flatMap(({ id }) => {
      const target = document.getElementById(id);
      if (!target || !page.contains(target)) return [];
      const heading = document.getElementById(target.getAttribute('aria-labelledby') ?? '');
      const label = heading?.previousElementSibling;
      return [{ id, target, heading: label?.classList.contains('lp-section-label') ? label : heading ?? target }];
    });
    let viewportTop = 0;
    let viewportBottom = 0;
    let bounds = new Map<SectionId, AnchorBounds>();
    let sizeChanged = true;
    let scrollFrame = 0;
    let historyFrame = 0;

    const measure = () => {
      const style = window.getComputedStyle(header);
      const headerTop = Number.parseFloat(style.insetBlockStart || style.top) || 0;
      viewportTop = Math.max(0, headerTop) + header.getBoundingClientRect().height + anchorGap;
      viewportBottom = Math.max(viewportTop + 1, window.innerHeight - anchorGap);
      page.style.setProperty('--lp-anchor-offset', `${viewportTop}px`);
      bounds = new Map(targets.map(({ id, target, heading }) => {
        const rect = target.getBoundingClientRect();
        const padding = window.getComputedStyle(target);
        const top = window.scrollY + rect.top + (parseFloat(padding.paddingTop) || 0);
        const bottom = window.scrollY + rect.bottom - (parseFloat(padding.paddingBottom) || 0);
        return [id, { top, bottom: Math.max(top, bottom), heading: window.scrollY + heading.getBoundingClientRect().top }];
      }));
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
        }
        else scheduleActive();
      });
    };
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href^="#"]') : null;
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
    <nav className="lp-desktop-nav" aria-label="Secciones de Calori"><SectionLinks active={active} /></nav>
    <div className="lp-header-actions">
      {actions}
      <details ref={menuRef} className="lp-mobile-menu">
        <summary aria-label="Secciones de Calori"><List size={22} aria-hidden="true" /></summary>
        <nav className="lp-mobile-links" aria-label="Navegación móvil">
          <SectionLinks active={active} />
          {mobileLogin}
        </nav>
      </details>
    </div>
  </header>;
}
