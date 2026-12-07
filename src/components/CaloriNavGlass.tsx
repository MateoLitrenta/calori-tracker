import { useEffect, useState, type RefObject } from 'react';
import type { GlassLens, GlassLensMotion } from '../vendor/liquid-glass/glass-lens';
import './CaloriNavGlass.css';

const plainMaterial = '(prefers-reduced-motion: reduce), (prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active)';

export default function CaloriNavGlass({ value, motionRef }: {
  value: string;
  motionRef: RefObject<GlassLensMotion | null>;
}) {
  const [Lens, setLens] = useState<typeof GlassLens | null>(null);

  useEffect(() => {
    if (!window.matchMedia || !window.WebGL2RenderingContext || !window.ResizeObserver || !window.IntersectionObserver) return;
    const preference = window.matchMedia(plainMaterial);
    let mounted = true;
    const update = () => {
      if (preference.matches) {
        setLens(null);
        return;
      }
      void import('../vendor/liquid-glass/glass-lens').then(module => {
        if (mounted && !preference.matches) setLens(() => module.GlassLens);
      }).catch(() => {});
    };
    update();
    preference.addEventListener('change', update);
    return () => {
      mounted = false;
      preference.removeEventListener('change', update);
    };
  }, []);

  return Lens ? <Lens value={value} motionRef={motionRef} className="calori-nav-glass-lens" /> : null;
}
