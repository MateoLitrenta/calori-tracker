export interface AnchorBounds {
  top: number;
  bottom: number;
  heading: number;
}

export function landingAnchorTop(bounds: AnchorBounds, viewportTop: number, viewportBottom: number) {
  const extra = viewportBottom - viewportTop - (bounds.bottom - bounds.top);
  return Math.max(0, extra >= 0 ? bounds.top - viewportTop - extra / 2 : bounds.heading - viewportTop);
}
