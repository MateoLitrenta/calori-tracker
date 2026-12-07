import type { RefObject } from 'react';
import type { GlassLensMotion } from '../vendor/liquid-glass/glass-lens';
import CaloriGlassLens from './CaloriGlassLens';
import './CaloriNavGlass.css';

const control = {
  optionSelector: '.bottom-nav-item',
  selectedSelector: '[aria-current="page"]',
};

export default function CaloriNavGlass({ value, motionRef }: {
  value: string;
  motionRef: RefObject<GlassLensMotion | null>;
}) {
  return <CaloriGlassLens value={value} control={control} motionRef={motionRef} className="calori-nav-glass-lens" />;
}
