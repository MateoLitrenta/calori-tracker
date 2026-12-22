'use client'

// GlassLens — the sliding glass lens of a segmented control / tab bar. Bring your own
// options (Radix Tabs, a radiogroup, anything) and put the lens first in the container:
//
//   <div role="radiogroup" data-glass-host className="relative isolate …">
//     <GlassLens value={value} />
//     {options.map(o => (
//       <button role="radio" aria-checked={o === value} …>
//         {o === value && <span data-glass-highlight className="absolute inset-0 rounded-full bg-white" />}
//         <span className="relative z-20">{o}</span>
//       </button>
//     ))}
//   </div>
//
// Contract: options carry role="radio" or role="tab"; the selected option contains the
// flat highlight element marked `data-glass-highlight`. Its background colour is the
// lens colour and its corners are the lens's corners: `rounded-full` travels as a pill,
// `rounded-lg` as a rounded rectangle, and the corners grow with the lens as it swells.
// Calori coordinates a single painted lens with the flat highlight. The selected
// CSS shape stays at its prior position until the canvas has its first frame.


import { useLayoutEffect, useRef, type RefObject } from 'react'

import { drawAround, paintLensSurface } from './dom-snapshot'
import { GlassStyles } from './glass-layer'
import { SPRINGS, clamp, getGlassEngine, lerp, stepSpring, surfaceColorOf, type GlassView, type Rgb, type Spring } from './engine'

/** One option is designed 80 units tall; the optics are scaled to the slider's 120-unit lens. */
const OPTION_UNITS = 80
const OPTICS = (OPTION_UNITS * 1.35) / 120
/** The lens swells while it travels: width +12 %, height +35 %. */
const TRAVEL_W = 0.12
const TRAVEL_H = 0.35
/** An option's centre and size; `r` = its corner radius in px, null for a pill. */
type Box = { x: number; y: number; w: number; h: number; r: number | null }

/** The corner radius of `el` in px (`rounded-lg`, `50%`) on a w × h box. */
function cornerOf(el: Element, w: number, h: number) {
  const v = getComputedStyle(el).borderTopLeftRadius
  return v.endsWith('%') ? (Math.min(w, h) * parseFloat(v)) / 100 : parseFloat(v) || 0
}

const svgCache = new WeakMap<Element, Map<string, HTMLImageElement>>()

function drawSvg(ctx: CanvasRenderingContext2D, el: SVGSVGElement, color: string, x: number, y: number, w: number, h: number, redraw: () => void) {
  let byColor = svgCache.get(el)
  if (!byColor) svgCache.set(el, (byColor = new Map()))
  let img = byColor.get(color)
  if (!img) {
    const clone = el.cloneNode(true) as SVGSVGElement
    clone.removeAttribute('class')
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
    clone.setAttribute('width', String(w))
    clone.setAttribute('height', String(h))
    clone.style.color = color
    img = new Image()
    img.onload = redraw
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(clone))}`
    byColor.set(color, img)
  }
  if (img.complete && img.naturalWidth) ctx.drawImage(img, x, y, w, h)
}

const visible = (c: string) => !!c && c !== 'transparent' && !/rgba\(.*,\s*0\)$/.test(c) && !/\/\s*0\)$/.test(c)

/**
 * Paints the container into `back` (everything beneath the lens) and the labels into `front` in
 * the selected colour. `through` is the colour a label has beneath the clear lens.
 */
function paintOptions(
  back: CanvasRenderingContext2D,
  front: CanvasRenderingContext2D,
  root: HTMLElement,
  selectedColor: string,
  through: (own: string) => string,
  redraw: () => void,
) {
  const o = root.getBoundingClientRect()
  let lang: string | undefined
  try {
    lang = Intl.getCanonicalLocales(document.documentElement.lang)[0]
  } catch {
    // Not a language tag: the default locale's rules apply.
  }
  const walk = (el: Element) => {
    if (el instanceof HTMLCanvasElement || el.hasAttribute('data-glass-highlight')) return
    const st = getComputedStyle(el)
    if (st.display === 'none' || st.visibility === 'hidden') return
    const r = el.getBoundingClientRect()
    const x = r.left - o.left
    const y = r.top - o.top
    if (el instanceof SVGSVGElement) {
      if (r.width < 1 || r.height < 1) return
      drawSvg(back, el, through(st.color), x, y, r.width, r.height, redraw)
      drawSvg(front, el, selectedColor, x, y, r.width, r.height, redraw)
      return
    }
    if (st.display !== 'contents' && r.width > 1 && r.height > 1) {
      const radius = Math.min(parseFloat(st.borderTopLeftRadius) || 0, r.width / 2, r.height / 2)
      if (visible(st.backgroundColor)) {
        back.beginPath()
        back.roundRect(x, y, r.width, r.height, radius)
        back.fillStyle = st.backgroundColor
        back.fill()
      }
      const bw = parseFloat(st.borderTopWidth) || 0
      if (bw > 0 && st.borderTopStyle !== 'none' && visible(st.borderTopColor)) {
        back.beginPath()
        back.roundRect(x + bw / 2, y + bw / 2, r.width - bw, r.height - bw, Math.max(0, radius - bw / 2))
        back.lineWidth = bw
        back.strokeStyle = st.borderTopColor
        back.stroke()
      }
    }
    for (const n of el.childNodes) {
      if (n instanceof Element) walk(n)
      else if (n.nodeType === Node.TEXT_NODE && n.textContent?.trim()) {
        const range = document.createRange()
        range.selectNodeContents(n)
        const m = range.getBoundingClientRect()
        if (m.width < 1) continue
        // Labels are drawn as the page shows them (`uppercase` tabs).
        const raw = n.textContent.trim()
        const text = st.textTransform === 'uppercase' ? raw.toLocaleUpperCase(lang) : st.textTransform === 'lowercase' ? raw.toLocaleLowerCase(lang) : raw
        for (const [ctx, color] of [
          [back, through(st.color)],
          [front, selectedColor],
        ] as const) {
          ctx.font = `${st.fontStyle} ${st.fontWeight} ${st.fontSize} ${st.fontFamily}`
          ctx.letterSpacing = st.letterSpacing === 'normal' ? '0px' : st.letterSpacing
          ctx.textAlign = 'left'
          ctx.textBaseline = 'alphabetic'
          const mt = ctx.measureText(text)
          ctx.fillStyle = color
          ctx.fillText(text, m.left - o.left, m.top - o.top + (m.height - mt.fontBoundingBoxAscent - mt.fontBoundingBoxDescent) / 2 + mt.fontBoundingBoxAscent)
        }
      }
    }
  }
  walk(root)
}

/** Optional visual-only input for a control that already owns its navigation and gestures. */
export type GlassLensMotion = {
  press: () => void
  move: (x: number, y: number) => void
  release: () => void
}

/** Read a control's accepted DOM selection without handling its input. */
type GlassLensControl = {
  optionSelector: string
  selectedSelector: string
  /** Keep the decorative canvas inside a horizontally scrolling strip. */
  clipInline?: boolean
}

export type GlassLensProps = {
  /** The selected value (any change slides the lens). `null` = nothing selected. */
  value: string | number | null
  disabled?: boolean
  control?: GlassLensControl
  motionRef?: RefObject<GlassLensMotion | null>
  className?: string
}

export function GlassLens({ value, disabled = false, control, motionRef, className }: GlassLensProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const syncRef = useRef<((slide: boolean) => void) | null>(null)

  useLayoutEffect(() => {
    const canvas = canvasRef.current
    const root = canvas?.parentElement
    const ctx = canvas?.getContext('2d')
    const engine = disabled ? null : getGlassEngine()
    if (!canvas || !root || !ctx || !engine) return
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')

    let target: Box | null = null
    let active = false
    let pressed = false
    /** The one pointer a press follows: a second finger on the options changes nothing. */
    let finger = -1
    /** Whether the selection last changed by a key (an arrow): the lens is there at once then, as a key is pressed often. */
    let byKey = false
    let drag: { x: number; y: number } | null = null
    let suppressClick = false
    let edge: Rgb = [0, 0, 0]
    let edgeWidth = 1
    let color: Rgb = [0, 0, 0]
    let surface: Rgb = [1, 1, 1]
    let selectedColor = 'white'
    let markerStyle: CSSStyleDeclaration | undefined
    let inkOption: HTMLElement | undefined
    /** The track the options sit on, as the clear lens shows it. */
    let track: Rgb = [1, 1, 1]
    const luminance = (c: readonly number[]) => {
      const [r, g, b] = c.map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
      return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }
    /** How well a colour reads on the track: its contrast with it, 1 to 21. */
    const reads = (css: string) => {
      const c = engine.resolveColor(css)
      const a = luminance([0, 1, 2].map((i) => lerp(track[i], c[i], c[3])))
      const b = luminance(track)
      return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
    }
    // Beneath the clear lens a label takes the selected colour too, so the colour changes at the
    // lens's edge. Not where the label would be lost on the track: there it keeps its own.
    const through = (own: string) => (reads(selectedColor) >= reads(own) ? selectedColor : own)
    const mx: Spring = { x: 0, v: 0 }
    const my: Spring = { x: 0, v: 0 }
    const mw: Spring = { x: 0, v: 0 }
    const mh: Spring = { x: 0, v: 0 }
    /** Corner radius (px) of a rounded-rectangle lens; it travels with the size. */
    const mr: Spring = { x: 0, v: 0 }
    const press: Spring = { x: 0, v: 0 }
    const place = (b: Box) => {
      mx.x = b.x
      my.x = b.y
      mw.x = b.w
      mh.x = b.h
      mr.x = b.r ?? Math.min(b.w, b.h) / 2
      mx.v = my.v = mw.v = mh.v = mr.v = 0
    }
    const optionSelector = control?.optionSelector ?? '[role="radio"], [role="tab"]'
    const options = () => {
      const a = root.getBoundingClientRect()
      return [...root.querySelectorAll<HTMLElement>(optionSelector)].map((el) => {
        const b = el.getBoundingClientRect()
        return { el, x: b.left - a.left + b.width / 2, y: b.top - a.top + b.height / 2, w: b.width, h: b.height }
      })
    }
    const nearest = (x: number, y: number) => {
      let best: ReturnType<typeof options>[number] | null = null
      let d = Infinity
      for (const o of options()) {
        const dd = Math.abs(o.x - x) + Math.abs(o.y - y) * 4
        if (dd < d) {
          d = dd
          best = o
        }
      }
      return best
    }
    const detachPointer = () => {
      removeEventListener('pointermove', onMove)
      removeEventListener('pointerup', onUp)
      removeEventListener('pointercancel', onUp)
      finger = -1
      pressed = false
      drag = null
    }
    let departureOption: HTMLElement | undefined
    const clearDeparture = () => {
      if (departureOption) delete departureOption.dataset.glassOrigin
      departureOption = undefined
      delete root.dataset.glassDeparting
      root.style.removeProperty('--glass-departure')
    }
    const trackInk = (option?: HTMLElement, ink = '') => {
      if (inkOption !== option && inkOption) delete inkOption.dataset.glassInk
      if (option && option.dataset.glassInk !== ink) option.dataset.glassInk = ink
      inkOption = option
    }
    let traveling = false
    const stop = () => {
      active = false
      // Clearing the pixels does not remove an absolute canvas from scrollable
      // overflow. Keep its cached buffer, but only lay it out on a fresh draw.
      canvas.style.display = 'none'
      traveling = false
      press.x = press.v = 0
      if (target) place(target)
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      delete root.dataset.glassMoving
      delete root.dataset.glassTraveling
      clearDeparture()
      trackInk()
      delete canvas.dataset.lensBox
      delete canvas.dataset.lensOpening
      delete canvas.dataset.lensDeformation
      delete canvas.dataset.lensPhase
      view.dirty = true
      const el = root.querySelector('[data-glass-highlight]')?.parentElement
      if (el) selectedColor = getComputedStyle(el).color
    }
    const start = () => {
      if (active || !target) return
      place(target)
      active = true
    }

    const view: GlassView = {
      canvas,
      ctx,
      dirty: false,
      visible: false,
      step: (dt, still) => {
        if (!active || !target) return false
        if (still) {
          stop()
          return false
        }
        let goal: Box = target
        if (drag && control) {
          goal = { ...target, x: drag.x, y: drag.y }
        } else if (drag) {
          const all = options()
          const near = nearest(drag.x, drag.y)
          if (near) {
            const xs = all.map((o) => o.x)
            const ys = all.map((o) => o.y)
            goal = { x: clamp(drag.x, Math.min(...xs), Math.max(...xs)),
              y: clamp(drag.y, Math.min(...ys), Math.max(...ys)), w: near.w, h: near.h, r: target.r }
          }
        }
        const spring = drag ? SPRINGS.drag : SPRINGS.slide
        const a = stepSpring(mx, goal.x, spring, dt)
        const b = stepSpring(my, goal.y, spring, dt)
        const c = stepSpring(mw, goal.w, spring, dt)
        const d = stepSpring(mh, goal.h, spring, dt)
        const f = goal.r !== null && stepSpring(mr, goal.r, spring, dt)
        const distance = Math.hypot(mx.x - target.x, my.x - target.y)
        // The original GlassLens stays open until its centre is within 6% of
        // the option's width. The existing press spring then releases into
        // contact with that option, independently of pointer release.
        traveling = control !== undefined && distance > target.w * 0.06
        const openness = control ? Number(pressed || traveling)
          : pressed ? 1 : clamp(distance / (Math.min(target.w, target.h) * 0.6))
        const e = stepSpring(press, openness, SPRINGS.press, dt)
        if (!pressed && distance < 1 && press.x < 0.15) delete root.dataset.glassTraveling
        else if ('glassMoving' in root.dataset) root.dataset.glassTraveling = ''
        const moving = a || b || c || d || e || f
        // The remaining spring tail cannot change the contour by a pixel.
        const aligned = distance < 0.5 && Math.hypot(mx.v, my.v) < 10 &&
          Math.abs(mw.x - target.w) < 0.5 && Math.abs(mh.x - target.h) < 0.5 &&
          (target.r === null || Math.abs(mr.x - target.r) < 0.5)
        // A signed spring can be at its deepest compression with near-zero
        // velocity. Require its magnitude to be small before returning to CSS.
        const remaining = control ? Math.abs(press.x) : press.x
        if (!pressed && (!moving || (aligned && remaining <= 0.02 && Math.abs(press.v) < 0.2))) {
          stop()
          return false
        }
        return moving
      },
      lens: () => {
        if (!active || !target) return null
        const pc = clamp(press.x)
        // GlassLens allows bounded geometric undershoot. Optical strength
        // remains clamped so compression cannot flash or lose its finish.
        const deformation = control ? clamp(press.x, -0.12, 1.15) : pc
        const frost = lerp(1, 0.16, pc)
        const padX = control?.clipInline ? 0 : 16
        // Room for the larger of the lens and its target: it may travel between sizes.
        const tall = Math.max(target.h, mh.x)
        const padTop = Math.round(tall * 0.3 + 6)
        const padBottom = Math.round(tall * 1.1 + 8)
        const box = root.getBoundingClientRect()
        // Absolute canvas positioning starts at the padding edge.
        const borderX = root.clientLeft
        const borderY = root.clientTop
        // The optics follow the lens's own height, so they scale as it changes size.
        const unit = mh.x / OPTION_UNITS
        const swell = 1 + TRAVEL_H * deformation
        const hx = (mw.x / 2) * (1 + TRAVEL_W * deformation)
        const hy = (mh.x / 2) * swell
        const bevel = lerp(OPTION_UNITS * 0.42, 62 * OPTICS, pc)
        const pill = target.r === null
        // The highlight's corners, growing with the glass; a pill stays a pill.
        const radius = pill ? 999 : Math.min(mr.x * swell, hx, hy)
        const origin = { left: box.left - padX, top: box.top - padTop }
        const width = control?.clipInline ? box.width : box.width + 2 * padX
        const height = root.offsetHeight + padTop + padBottom
        if (control) {
          canvas.dataset.lensBox = [mx.x - hx, my.x - hy, hx * 2, hy * 2].map(n => n.toFixed(2)).join(',')
          canvas.dataset.lensOpening = pc.toFixed(3)
          canvas.dataset.lensDeformation = deformation.toFixed(3)
          canvas.dataset.lensPhase = drag ? 'drag' : pressed ? 'press' : traveling ? 'travel' : 'settle'
          // Pick the ink for a label centred inside the changing contour. Near
          // the orange-to-clear transition, use the full black/white range.
          const near = pc < 0.68 ? nearest(mx.x, my.x) : null
          const covered = near && Math.abs(near.x - mx.x) < hx - 10
          trackInk(covered ? near.el : undefined, pc < 0.35 ? 'orange' : 'black')
        }
        return {
          left: -padX - borderX,
          top: -padTop - borderY,
          width,
          height,
          unit,
          cx: padX + mx.x,
          cy: padTop + my.x,
          hx,
          hy,
          radius,
          bodyX: 0,
          // Shading deeper than a square corner would meet in diagonal seams: the bevel stays
          // within the corner, and the bend keeps the depth it has on a pill.
          bevel: pill ? bevel : Math.min(bevel, (radius / unit) * 1.2),
          band: pill ? undefined : bevel * 0.35,
          shadow: 0.10 * pc,
          shadowSoftness: 34 * OPTICS * lerp(0.6, 1, pc),
          shadowOffset: 22 * OPTICS * lerp(0.5, 1, pc),
          strength: pc,
          // At rest the same rim and fill as the CSS pill are already painted.
          border: edge,
          borderWidth: edgeWidth,
          borderAlpha: (control && markerStyle ? engine.resolveColor(markerStyle.borderTopColor)[3] : 1) * (1 - pc * 0.85),
          color,
          surface,
          edgeClear: 0,
          refraction: {
            paint: (back, front) => {
              if (control && markerStyle) {
                drawAround(back, document.body, { ...origin, width, height }, 0, {
                  skip: el => el === canvas || el.matches(optionSelector) || el.matches('[data-glass-highlight], [data-glass-skip]'),
                  onStale: () => { view.dirty = true; engine.wake() },
                })
                // The finish is mixed into the same optical contour by the engine's frost.
                // Keep the DOM icons, text and focus above the glass rather than refracting them.
                paintLensSurface(front, markerStyle, {
                  x: padX + mx.x - hx + edgeWidth, y: padTop + my.x - hy + edgeWidth,
                  w: hx * 2 - edgeWidth * 2, h: hy * 2 - edgeWidth * 2,
                }, `rgb(${track.map(channel => channel * 255).join(' ')})`)
                return
              }
              back.translate(padX, padTop)
              front.translate(padX, padTop)
              paintOptions(back, front, root, selectedColor, through, () => {
                view.dirty = true
                engine.wake()
              })
            },
            refract: lerp(6, 37, pc) * OPTICS * lerp(0.06, 1, pc),
            magnify: 0.12 * pc,
            dispersion: 0.12 * pc,
            blurCenter: lerp(0.35, 4, frost),
            blurEdge: lerp(2.2, 4, frost),
            frost,
          },
          cursorLight: true,
          pointerLight: false,
          // What the lens's rim mirrors while it travels (clear): the page around the options.
          reflection: {
            height: tall,
            paint: (around, reach) => {
              drawAround(around, document.body, { ...origin, width, height }, reach, {
                skip: (el) => el === canvas || el.hasAttribute('data-glass-skip') || (!!control && el.hasAttribute('data-glass-highlight')),
                onStale: () => {
                  view.dirty = true
                  engine.wake()
                },
              })
            },
          },
          screenX: box.left + mx.x,
          screenY: box.top + my.x,
        }
      },
      // The flat highlight hides only once the lens has drawn its first frame.
      drawn: () => {
        if (!active || 'glassMoving' in root.dataset) return
        canvas.style.display = 'block'
        root.dataset.glassMoving = ''
        root.dataset.glassTraveling = ''
        clearDeparture()
      },
      lost: () => {
        suppressClick = moved
        detachPointer()
        stop()
        if (motionRef) motionRef.current = null
        if (control) delete root.dataset.glassControlled
      },
    }

    const measure = (): Box | null => {
      const hl = root.querySelector<HTMLElement>('[data-glass-highlight]')
      const el = control ? root.querySelector<HTMLElement>(control.selectedSelector) : hl?.parentElement
      if (!hl || !el) return null
      const a = root.getBoundingClientRect()
      const b = el.getBoundingClientRect()
      if (b.width < 2 || b.height < 2) return null
      const marker = getComputedStyle(hl)
      if (control) markerStyle = marker
      const c = engine.resolveColor(control ? marker.getPropertyValue('--fit-selection-fill') : marker.backgroundColor)
      color = [c[0], c[1], c[2]]
      const rim = engine.resolveColor(marker.borderTopColor)
      edge = [rim[0], rim[1], rim[2]]
      edgeWidth = parseFloat(marker.borderTopWidth) || 0
      const s = engine.resolveColor(surfaceColorOf(root.parentElement))
      surface = [s[0], s[1], s[2]]
      const t = engine.resolveColor(getComputedStyle(root).backgroundColor)
      track = [lerp(s[0], t[0], t[3]), lerp(s[1], t[1], t[3]), lerp(s[2], t[2], t[3])]
      const st = getComputedStyle(el)
      if (!active) selectedColor = st.color
      // The corners the highlight shows: its own, or its option's when the option clips it.
      let r = cornerOf(hl, b.width, b.height)
      if (st.overflowX !== 'visible' || st.overflowY !== 'visible') r = Math.max(r, cornerOf(el, b.width, b.height))
      const w = b.width
      const h = b.height
      return { x: b.left - a.left + w / 2, y: b.top - a.top + h / 2, w, h, r: r >= Math.min(w, h) / 2 - 0.5 ? null : r }
    }
    const sync = (slide: boolean) => {
      const keepColor = selectedColor
      const old = target
      const next = measure()
      const same =
        !!next &&
        !!old &&
        Math.abs(next.x - old.x) < 0.5 &&
        Math.abs(next.y - old.y) < 0.5 &&
        Math.abs(next.w - old.w) < 0.5 &&
        Math.abs(next.h - old.h) < 0.5 &&
        next.r === old.r
      if (same) return
      if (!slide || byKey || !next || !old || !view.visible || reduced.matches) {
        target = next
        if (active && !pressed) stop()
        return
      }
      selectedColor = keepColor
      if (!('glassMoving' in root.dataset)) {
        // React has accepted the new tab. Keep the CSS contour at the lens's
        // last position while the first WebGL frame is still queued.
        const previous = 'glassDeparting' in root.dataset && active
          ? { x: mx.x, y: my.x, w: mw.x, h: mh.x } : old
        clearDeparture()
        departureOption = nearest(previous.x, previous.y)?.el
        if (departureOption) departureOption.dataset.glassOrigin = ''
        root.style.setProperty('--glass-departure',
          `translate(${previous.x - next.x}px, ${previous.y - next.y}px) scale(${previous.w / next.w}, ${previous.h / next.h})`)
        root.dataset.glassDeparting = ''
      }
      start()
      target = next
      engine.wake()
    }
    syncRef.current = sync
    sync(false)

    // Every press moves the lens that already represents the accepted option.
    // A drag may preview another option, but only a release inside commits it.
    let down = { x: 0, y: 0 }
    let moved = false
    const local = (event: PointerEvent) => {
      const box = root.getBoundingClientRect()
      return { x: event.clientX - box.left, y: event.clientY - box.top }
    }
    const onMove = (event: PointerEvent) => {
      if (event.pointerId !== finger) return
      const point = local(event)
      if (!moved && Math.hypot(point.x - down.x, point.y - down.y) < 4) return
      moved = true
      drag = point
      engine.wake()
    }
    const onUp = (event: PointerEvent) => {
      if (event.pointerId !== finger) return
      detachPointer()
      suppressClick = moved
      if (moved && event.type === 'pointerup') {
        const point = local(event)
        if (point.x >= 0 && point.y >= 0 && point.x <= root.clientWidth && point.y <= root.clientHeight) {
          const option = nearest(point.x, point.y)?.el
          if (option && !option.matches('[aria-checked="true"], [aria-selected="true"]')) {
            option.focus({ preventScroll: true })
            option.click()
          }
        }
      }
      engine.wake()
    }
    const onClick = (event: MouseEvent) => {
      // Touch and a mouse dragged inside the control may both synthesize a
      // trailing click. The release handler already resolved that gesture.
      if (!suppressClick || !event.isTrusted || event.detail === 0) return
      event.preventDefault()
      event.stopPropagation()
      suppressClick = false
    }
    const onDown = (event: PointerEvent) => {
      byKey = false
      if (event.button !== 0 || finger !== -1 || reduced.matches || !target || !view.visible) return
      const option = event.target instanceof Element ? event.target.closest('[role="radio"], [role="tab"]') : null
      if (!option || option.matches(':disabled, [aria-disabled="true"], [data-disabled]')) return
      suppressClick = false
      pressed = true
      finger = event.pointerId
      moved = false
      down = local(event)
      start()
      addEventListener('pointermove', onMove)
      addEventListener('pointerup', onUp)
      addEventListener('pointercancel', onUp)
      engine.wake()
    }
    const onKey = () => {
      byKey = true
    }
    const touchAction = root.style.touchAction
    if (control) root.dataset.glassControlled = ''
    if (motionRef) {
      motionRef.current = {
        press: () => {
          if (!target || !view.visible || reduced.matches) return
          pressed = true
          start()
          engine.wake()
        },
        move: (x, y) => {
          if (!pressed) return
          drag = { x, y }
          engine.wake()
        },
        release: () => {
          if (!pressed) return
          pressed = false
          drag = null
          engine.wake()
        },
      }
    } else if (!control) {
      root.addEventListener('pointerdown', onDown)
      root.addEventListener('click', onClick, { capture: true })
      root.addEventListener('keydown', onKey, { capture: true })
      root.style.touchAction = 'pan-y'
    }
    const io = new IntersectionObserver(([entry]) => {
      view.visible = entry.isIntersecting
      if (!view.visible) {
        suppressClick = moved
        detachPointer()
        stop()
      }
    })
    io.observe(root)
    const ro = new ResizeObserver(() => {
      // A layout change is not a selection change. Retarget even mid-slide;
      // sync settles to CSS, or continues a held gesture in the new geometry.
      sync(false)
      if (active && target && pressed) {
        place(target)
        drag = null
        view.dirty = true
        engine.wake()
      }
    })
    ro.observe(root)
    engine.add(view)

    return () => {
      engine.remove(view)
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      io.disconnect()
      ro.disconnect()
      if (motionRef) motionRef.current = null
      if (control) {
        delete root.dataset.glassControlled
        trackInk()
      } else {
        root.removeEventListener('pointerdown', onDown)
        root.removeEventListener('click', onClick, { capture: true })
        root.removeEventListener('keydown', onKey, { capture: true })
        root.style.touchAction = touchAction
      }
      detachPointer()
      syncRef.current = null
      delete root.dataset.glassMoving
      delete root.dataset.glassTraveling
      clearDeparture()
    }
  }, [control, disabled, motionRef])

  useLayoutEffect(() => {
    syncRef.current?.(true)
  }, [value])

  return (
    <>
      <GlassStyles />
      <canvas
        ref={canvasRef}
        className={className}
        aria-hidden
        style={{ display: 'none', position: 'absolute', zIndex: control ? 1 : 30, maxWidth: 'none', pointerEvents: 'none', width: 0, height: 0 }}
      />
    </>
  )
}

export default GlassLens
