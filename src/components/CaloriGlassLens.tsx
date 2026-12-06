import { useEffect, useState } from 'react';
import type { GlassLens } from '../vendor/liquid-glass/glass-lens';

const plainMaterial = '(prefers-reduced-motion: reduce), (prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active)';

export default function CaloriGlassLens({ value }: { value: string }) {
  const [Lens, setLens] = useState<typeof GlassLens | null>(null);

  useEffect(() => {
    if (!window.matchMedia || !window.WebGL2RenderingContext || !window.ResizeObserver || !window.IntersectionObserver) return;
    const preference = window.matchMedia(plainMaterial);
    let mounted = true;
    function update() {
      if (preference.matches) {
        setLens(null);
        return;
      }
      // Keep the radio group interactive while the decorative module loads, or if its chunk is unavailable.
      void import('../vendor/liquid-glass/glass-lens').then(module => {
        if (mounted && !preference.matches) setLens(() => module.GlassLens);
      }).catch(() => {});
    }
    update();
    preference.addEventListener('change', update);
    return () => {
      mounted = false;
      preference.removeEventListener('change', update);
    };
  }, []);

  return Lens ? <Lens value={value} /> : null;
}
