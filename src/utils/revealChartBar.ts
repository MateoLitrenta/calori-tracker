/** Move only the horizontal plot, and only as far as the selected bar needs. */
export function revealChartBar(viewport: HTMLElement, active: HTMLElement) {
  const left = viewport.getBoundingClientRect().left + viewport.clientLeft;
  const right = left + viewport.clientWidth;
  const bar = active.getBoundingClientRect();
  if (bar.left < left) viewport.scrollLeft -= Math.ceil(left - bar.left);
  else if (bar.right > right) viewport.scrollLeft += Math.ceil(bar.right - right);
}
