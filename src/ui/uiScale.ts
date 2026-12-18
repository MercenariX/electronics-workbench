// DOM rects and pointer coordinates are in viewport pixels, CSS left/top
// for zoomed chrome are in local units. The SVG board is never zoomed here.
export const uiZoom = () => Number(document.documentElement.style.getPropertyValue('--ui-scale')) || 1
export function positionPanel(el: HTMLElement, x: number, y: number, pad = 4) {
  const scale = uiZoom()
  const rect = el.getBoundingClientRect()
  el.style.left = Math.max(pad, Math.min(x, innerWidth - rect.width - pad)) / scale + 'px'
  el.style.top = Math.max(pad, Math.min(y, innerHeight - rect.height - pad)) / scale + 'px'
}
