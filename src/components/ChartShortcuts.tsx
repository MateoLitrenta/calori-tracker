import { useLayoutEffect, useRef, useState } from 'react';
import { ChartBar, Footprints, ForkKnife, Scales, ArrowsLeftRight } from '@phosphor-icons/react';
import './ChartShortcuts.css';

const shortcuts = [
  ['summary', 'Resumen', 'Summary', ChartBar],
  ['activity', 'Actividad', 'Activity', Footprints],
  ['macros', 'Macros', 'Macros', ForkKnife],
  ['weight', 'Peso', 'Weight', Scales],
  ['compare', 'Comparar', 'Compare', ArrowsLeftRight],
] as const;

type Section = typeof shortcuts[number][0];
type Destination = { id: Section; panel: HTMLElement; top: number; height: number };

export default function ChartShortcuts({ en, compare, takeWeightJump, scope, empty }: {
  en: boolean; compare: boolean; takeWeightJump: () => boolean; scope: string; empty: boolean;
}) {
  const nav = useRef<HTMLElement>(null);
  const visit = useRef<(id: Section) => void>(() => {});
  const [active, setActive] = useState<Section>('summary');

  useLayoutEffect(() => {
    const bar = nav.current, view = bar?.parentElement, container = view?.closest('main');
    if (!bar || !view || !container || typeof ResizeObserver === 'undefined') return;
    const main = container;
    let items: Destination[] = [];
    let inset = 0, bottom = 0, end = 0, frame = 0;
    let chosen: Section | undefined, highlighted: Section | undefined;
    let motion: number | undefined;
    const measure = () => {
      const origin = main.getBoundingClientRect().top - main.scrollTop;
      // Sticky is relative to the scrollport's content edge, below desktop padding.
      inset = empty ? 0 : bar.offsetHeight + parseFloat(getComputedStyle(bar).top)
        + parseFloat(getComputedStyle(main).paddingTop) + 8;
      bottom = parseFloat(getComputedStyle(main).scrollPaddingBottom) || 0;
      end = main.scrollHeight - main.clientHeight;
      items = Array.from(view.querySelectorAll<HTMLElement>(':scope > [data-section]'), panel => {
        const rect = panel.getBoundingClientRect();
        return { id: panel.dataset.section as Section, panel, top: rect.top - origin, height: rect.height };
      });
    };
    function track() {
      frame = 0;
      const scroll = main.scrollTop;
      if (motion !== undefined && Math.abs(scroll - motion) > 2) return;
      motion = undefined;
      const top = scroll + inset, limit = scroll + main.clientHeight - bottom;
      const explicit = items.find(i => i.id === chosen);
      // Keep the requested card while its heading is readable, even for a
      // shared desktop row or a destination clamped by the end of the page.
      if (explicit && explicit.top >= top - 3 && explicit.top + 42 <= limit) return;
      chosen = undefined;
      let current = items[0];
      for (const item of items) {
        if (item.top <= top + Math.max(12, (limit - top) * .24) &&
          item.top > current.top + 2) current = item;
      }
      if (end > 2 && scroll >= end - 2) current = items.at(-1)!;
      if (current && current.id !== highlighted) {
        highlighted = current.id;
        setActive(current.id);
      }
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(track);
    }
    function resize() {
      measure();
      schedule();
    }
    function release() {
      motion = undefined;
      schedule();
    }
    function navigate(id: Section, restore = false) {
      measure();
      const item = items.find(i => i.id === id);
      if (!item) return;
      const scroll = main.scrollTop;
      const inView = item.top >= scroll + inset - 2 && item.top + item.height <= scroll + main.clientHeight - bottom + 2;
      chosen = highlighted = id;
      setActive(id);
      item.panel.focus({ preventScroll: true });
      motion = inView ? scroll : Math.max(0, Math.min(end, item.top - inset));
      const instant = restore || matchMedia('(prefers-reduced-motion: reduce)').matches;
      main.scrollTo({ top: motion, behavior: instant ? 'instant' : 'smooth' });
      schedule();
    }
    visit.current = navigate;
    if (takeWeightJump()) {
      navigate('weight', true);
    }
    if (empty) {
      if (frame) cancelAnimationFrame(frame);
      return;
    }
    const observer = new ResizeObserver(resize);
    for (const el of [main, view, ...view.children]) observer.observe(el);
    main.addEventListener('scroll', schedule, { passive: true });
    const interrupts = ['wheel', 'touchstart', 'pointerdown', 'keydown', 'scrollend'];
    for (const type of interrupts) main.addEventListener(type, release, { passive: true });
    resize();
    return () => {
      observer.disconnect();
      main.removeEventListener('scroll', schedule);
      for (const type of interrupts) main.removeEventListener(type, release);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [scope, compare, takeWeightJump, empty]);

  return <nav ref={nav} hidden={empty} className="chart-shortcuts" aria-label={en ? 'Jump to section' : 'Ir a sección'}>
    {shortcuts.map(([id, es, english, Icon]) => (id !== 'compare' || compare) &&
      <button type="button" key={id} aria-current={active === id ? 'location' : undefined}
        onClick={() => visit.current(id)}><Icon size={16} aria-hidden="true" />{en ? english : es}</button>)}
  </nav>;
}
