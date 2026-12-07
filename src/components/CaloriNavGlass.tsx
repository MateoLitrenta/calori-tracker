import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from 'react';
import type { GlassOptics } from '../vendor/liquid-glass/glass-layer';
import './CaloriNavGlass.css';

type GlassModule = typeof import('../vendor/liquid-glass/glass-layer');
export type CaloriNavGlassHandle = {
  start: () => void;
  move: () => void;
  end: (remainingMotion?: number) => void;
};

const plainMaterial = '(prefers-reduced-motion: reduce), (prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active)';
const optics: GlassOptics = {
  refraction: 1.2,
  dispersion: 0.07,
  light: 0.72,
  rim: 0.82,
  fresnel: 0.85,
  mirror: 0.25,
  shadow: 0,
  cursorLight: false,
};

/** Decorative only: BottomNav remains the sole owner of pointer capture and navigation. */
export default function CaloriNavGlass({ value, ref }: { value: string; ref?: Ref<CaloriNavGlassHandle> }) {
  const host = useRef<HTMLSpanElement>(null);
  const loaded = useRef<GlassModule | null>(null);
  const finishTimer = useRef<number | null>(null);
  const previousValue = useRef(value);
  const [kit, setKit] = useState<GlassModule | null>(null);

  const clearFinish = useCallback(() => {
    if (finishTimer.current !== null) window.clearTimeout(finishTimer.current);
    finishTimer.current = null;
  }, []);
  const start = useCallback(() => {
    clearFinish();
    if (!host.current || !loaded.current) return;
    host.current.dataset.active = '';
    loaded.current.followGlass(host.current);
  }, [clearFinish]);
  const end = useCallback((remainingMotion = 0) => {
    clearFinish();
    const finish = () => {
      finishTimer.current = null;
      host.current?.removeAttribute('data-active');
    };
    if (remainingMotion > 0 && host.current?.hasAttribute('data-active')) {
      loaded.current?.followGlass(host.current);
      finishTimer.current = window.setTimeout(finish, remainingMotion);
    } else finish();
  }, [clearFinish]);

  useImperativeHandle(ref, () => ({ start, move: start, end }), [start, end]);
  useLayoutEffect(() => {
    if (previousValue.current === value) return;
    previousValue.current = value;
    start();
    end(240);
  }, [value, start, end]);

  useLayoutEffect(() => {
    const element = host.current;
    const buttons = element?.closest('.bottom-nav-track')?.querySelectorAll<HTMLButtonElement>('.bottom-nav-item');
    const first = buttons?.[0];
    if (!element || !kit || !first) return;

    // The marker can still be over the previous destination after aria-current changes.
    let covered: HTMLButtonElement | undefined;
    const syncInk = () => {
      const left = first.getBoundingClientRect();
      const marker = element.getBoundingClientRect();
      const index = Math.floor((marker.left + marker.width / 2 - left.left) / left.width);
      const next = buttons?.[index];
      if (covered === next) return;
      covered?.removeAttribute('data-nav-ink');
      if (next) next.dataset.navInk = '';
      covered = next;
    };
    syncInk();
    element.addEventListener('glass-measure', syncInk);
    const observer = new ResizeObserver(syncInk);
    observer.observe(element);
    return () => {
      observer.disconnect();
      element.removeEventListener('glass-measure', syncInk);
      covered?.removeAttribute('data-nav-ink');
    };
  }, [kit]);

  useEffect(() => {
    if (!window.CSS?.supports('opacity', 'round(down, .6, 1)') || !window.matchMedia || !window.WebGL2RenderingContext || !window.ResizeObserver || !window.IntersectionObserver) return;
    const preference = window.matchMedia(plainMaterial);
    let mounted = true;
    const update = () => {
      if (preference.matches) {
        end();
        loaded.current = null;
        setKit(null);
        return;
      }
      void import('../vendor/liquid-glass/glass-layer').then(module => {
        if (!mounted || preference.matches) return;
        loaded.current = module;
        setKit(module);
      }).catch(() => {});
    };
    update();
    preference.addEventListener('change', update);
    return () => {
      mounted = false;
      loaded.current = null;
      clearFinish();
      preference.removeEventListener('change', update);
    };
  }, [clearFinish, end]);

  if (!kit) return null;
  const { GlassLayer } = kit;
  return (
    <span ref={host} className="calori-nav-glass" data-glass-host="" aria-hidden="true">
      <GlassLayer material="clear" tint={0.34} optics={optics} swell={false} pull={false}
        backdrop=".bottom-nav-track" except=".bottom-nav-indicator, .bottom-nav-item"
        live={false} slack={{ x: 320, y: 8, fixedWidth: true }} />
    </span>
  );
}
