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
  tintColor: 'var(--fit-selection-fill)',
  refraction: 1.1,
  dispersion: 0.04,
  light: 0.45,
  shadow: 0,
  mirror: 0,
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

  useEffect(() => {
    if (!window.matchMedia || !window.WebGL2RenderingContext || !window.ResizeObserver || !window.IntersectionObserver) return;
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
      <GlassLayer material="clear" tint={0.88} optics={optics} swell={false} pull={false}
        backdrop=".bottom-nav-track" except=".bottom-nav-indicator, .bottom-nav-item"
        live={false} slack={{ x: 320, y: 8, fixedWidth: true }} />
    </span>
  );
}
