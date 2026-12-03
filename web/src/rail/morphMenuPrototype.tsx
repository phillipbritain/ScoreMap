/*
 * PROTOTYPE, throwaway (see docs/agents/prototyping.md): iOS-style morphing menus for the top rail's
 * Scenario button and the rail's More button (Menu on a phone), each panel growing out of its button
 * and shrinking back into it. Three variants of how, on the running app, switched with ?morphProto=
 * (A, B, C, or off for today's), the bar at the top, or [ and ]. Local runs only.
 *
 * It works on the page as drawn, outside React: a new popover is found by watching the page, and its
 * way out is played on a copy, as the app takes the popover away 120 ms after it closes.
 */
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import './morphMenuPrototype.css'

type Variant = 'off' | 'A' | 'B' | 'C'
const variants: Variant[] = ['off', 'A', 'B', 'C']
const names: Record<Variant, string> = {
  off: 'Today (slide and fade)',
  A: 'Grow out of the button',
  B: 'Button becomes the panel (iOS glass)',
  C: 'Pop from the button',
}
const param = 'morphProto'

const readVariant = (): Variant => {
  const value = new URLSearchParams(window.location.search).get(param)
  return variants.includes(value as Variant) ? (value as Variant) : 'A'
}

/** ?morphSlow=<n>: every animation the prototype plays runs n times slower, to see it frame by frame. */
const slow = Number(new URLSearchParams(window.location.search).get('morphSlow')) || 1
if (slow !== 1) {
  const animate = Element.prototype.animate
  Element.prototype.animate = function (keyframes, options) {
    const timing = typeof options === 'number' ? { duration: options } : { ...options }
    for (const key of ['duration', 'delay'] as const) {
      if (typeof timing[key] === 'number') timing[key] = (timing[key] as number) * slow
    }
    return animate.call(this, keyframes, timing)
  }
}

/** The popovers this tries: Scenario's, More's, and the phone Menu's. */
const morphed = ['scenario', 'more', 'menu']

/** A spring, as CSS linear() points: response in seconds, damping ratio below 1 overshoots. */
function spring(damping: number, response = 0.4, points = 40): { easing: string; duration: number } {
  const omega = (2 * Math.PI) / response
  const duration = Math.min(1.2, 4.6 / (damping * omega))
  const values: string[] = []
  for (let i = 0; i <= points; i++) {
    const t = (i / points) * duration
    const decay = Math.exp(-damping * omega * t)
    const wd = omega * Math.sqrt(Math.max(1e-6, 1 - damping * damping))
    const x = 1 - decay * (Math.cos(wd * t) + ((damping * omega) / wd) * Math.sin(wd * t))
    values.push(x.toFixed(4))
  }
  values[values.length - 1] = '1'
  return { easing: `linear(${values.join(', ')})`, duration: duration * 1000 }
}

/** A spring's progress, 0 to 1 (past 1 as it overshoots), sampled evenly over its duration. */
function springSteps(damping: number, response: number, samples = 36): { steps: number[]; duration: number } {
  const omega = (2 * Math.PI) / response
  const duration = Math.min(1.2, 4.6 / (damping * omega))
  const wd = omega * Math.sqrt(Math.max(1e-6, 1 - damping * damping))
  const steps = Array.from({ length: samples + 1 }, (_, i) => {
    const t = (i / samples) * duration
    return 1 - Math.exp(-damping * omega * t) * (Math.cos(wd * t) + ((damping * omega) / wd) * Math.sin(wd * t))
  })
  steps[samples] = 1
  return { steps, duration: duration * 1000 }
}

const bouncy = spring(0.72, 0.42)
const smooth = spring(1, 0.3)

/** Which button opened a popover: the lit popover button of the rail it's in. */
function openerOf(popover: HTMLElement): HTMLElement | null {
  const root = popover.closest('.top-rail, .rail')
  if (!root) return null
  for (const name of morphed) {
    const button = root.querySelector<HTMLElement>(`[data-popover-button="${name}"]`)
    if (button && button.getAttribute('aria-expanded') === 'true') return button
  }
  return null
}

const surfaceOf = (button: HTMLElement) => (button.closest('.rail__group') as HTMLElement | null) ?? button

interface Box {
  left: number
  top: number
  width: number
  height: number
  radius: string
}

const boxOf = (element: HTMLElement): Box => {
  const { left, top, width, height } = element.getBoundingClientRect()
  return { left, top, width, height, radius: getComputedStyle(element).borderRadius }
}

const frame = ({ left, top, width, height, radius }: Box) => ({
  left: `${left}px`,
  top: `${top}px`,
  width: `${width}px`,
  height: `${height}px`,
  borderRadius: radius,
})

/** A fixed shape on the page, drawn as the panel is, that morphs between two boxes. */
function shell(look: HTMLElement, from: Box, to: Box, timing: { easing: string; duration: number }, glass: boolean) {
  const style = getComputedStyle(look)
  const element = document.createElement('div')
  Object.assign(element.style, {
    position: 'fixed',
    zIndex: '50',
    pointerEvents: 'none',
    boxSizing: 'border-box',
    border: style.border,
    background: glass ? '' : style.backgroundColor,
    boxShadow: '0 10px 30px rgb(0 0 0 / 0.35)',
  })
  if (glass) element.classList.add('morph-proto__glass')
  document.body.append(element)
  const animation = element.animate([frame(from), frame(to)], { ...timing, fill: 'forwards' })
  return { element, animation }
}

/** Puts the panel over its button (B): its corner on the button's matching corner. */
function overButton(popover: HTMLElement, button: HTMLElement) {
  const parent = popover.offsetParent as HTMLElement | null
  if (!parent) return
  const surface = surfaceOf(button).getBoundingClientRect()
  const area = parent.getBoundingClientRect()
  const fromRight = popover.closest('.rail') !== null
  popover.style.top = `${surface.top - area.top}px`
  if (fromRight) {
    popover.style.right = `${area.right - surface.right}px`
    popover.style.left = 'auto'
  } else {
    popover.style.left = `${surface.left - area.left}px`
    popover.style.right = 'auto'
  }
  popover.style.zIndex = '3'
}

function opened(popover: HTMLElement, variant: Variant) {
  const button = openerOf(popover)
  if (!button) return
  popover.dataset.morphProto = variant
  popover.style.animation = 'none'
  if (variant === 'B') {
    openB(popover, button)
    return
  }
  const from = boxOf(surfaceOf(button))
  const to = boxOf(popover)
  if (variant === 'C') {
    const origin = `${from.left + from.width / 2 - to.left}px ${from.top + from.height / 2 - to.top}px`
    popover.style.transformOrigin = origin
    popover.animate(
      [
        { transform: 'scale(0.15)', opacity: 0, filter: 'blur(10px)' },
        { opacity: 1, offset: 0.35 },
        { transform: 'scale(1)', opacity: 1, filter: 'blur(0)' },
      ],
      bouncy,
    )
    return
  }
  const timing = spring(0.8, 0.38)
  const { element } = shell(popover, from, to, timing, false)
  popover.animate(
    [
      { opacity: 0, filter: 'blur(6px)', transform: 'scale(0.96)' },
      { opacity: 0, filter: 'blur(6px)', transform: 'scale(0.96)', offset: 0.25 },
      { opacity: 1, filter: 'blur(0)', transform: 'scale(1)' },
    ],
    { duration: timing.duration * 0.8, easing: 'ease-out', fill: 'backwards' },
  )
  // The shape sits over the page, so it fades as the panel's content comes in under it.
  element
    .animate([{ opacity: 1 }, { opacity: 0 }], { duration: timing.duration * 0.35, delay: timing.duration * 0.45, fill: 'forwards' })
    .finished.then(() => element.remove())
}

/** The button's corner radius in px: half its height for a round one. */
const buttonRadius = (surface: HTMLElement) => {
  const { height } = surface.getBoundingClientRect()
  return Math.min(height / 2, parseFloat(getComputedStyle(surface).borderTopLeftRadius) || 0)
}

const panelRadius = 26

/**
 * The glass's path between the panel and its button, frame by frame along a spring: `toward` is how far
 * along each frame is from the panel (0) to the button (1). It grows round before it reaches the button,
 * as iOS's do: its box turns square by 60% of the way and its corners full circles by 80%, so its last
 * stretch is a circle shrinking into the button's (or, opening, growing out of it). Its size goes evenly
 * between the two; the corner they share (top left on the top rail, top right on the rail) stays on both.
 *
 * Two sets of keyframes on the same steps, to be played with the same timing: the transform, which iOS
 * Safari moves on the GPU as plain keyframes eased linearly, and the corner radii, which can't move there,
 * each undoing its frame's scale so the corners stay round.
 */
function glassPath(panel: DOMRect, button: DOMRect, buttonRadius: number, toward: number[]) {
  const at = (a: number, b: number, p: number) => a + (b - a) * p
  const clamp = (p: number) => Math.min(1, Math.max(0, p))
  const fromLeft = Math.abs(panel.left - button.left) <= Math.abs(panel.right - button.right)
  const frames = toward.map((u, i) => {
    const offset = i / (toward.length - 1)
    const size = at(Math.sqrt(panel.width * panel.height), button.width, u)
    const aspect = at(panel.width / panel.height, button.width / button.height, clamp(u / 0.6))
    const width = size * Math.sqrt(aspect)
    const height = size / Math.sqrt(aspect)
    // As round, for its size, as the button: a circle, for a round one.
    const roundness = buttonRadius / (Math.min(button.width, button.height) / 2)
    const radius = at(panelRadius, (Math.min(width, height) / 2) * roundness, clamp((u - 0.2) / 0.6))
    const top = at(panel.top, button.top, u)
    const left = fromLeft ? at(panel.left, button.left, u) : at(panel.right, button.right, u) - width
    const sx = width / panel.width
    const sy = height / panel.height
    return {
      move: { offset, transform: `translate(${left - panel.left}px, ${top - panel.top}px) scale(${sx}, ${sy})` },
      corners: { offset, borderRadius: `${radius / sx}px / ${radius / sy}px` },
    }
  })
  return { moves: frames.map((f) => f.move), corners: frames.map((f) => f.corners) }
}

/**
 * The panel's glass: an element of its own under its content (an element, not a ::before, as iOS Safari
 * may not move a pseudo-element's animation on the GPU), first in it, so it grows apart from the content.
 */
function glassOf(panel: HTMLElement): HTMLElement {
  const found = panel.querySelector<HTMLElement>(':scope > .morph-proto__glass-layer')
  if (found) return found
  const layer = document.createElement('div')
  layer.className = 'morph-proto__glass-layer'
  layer.setAttribute('aria-hidden', 'true')
  panel.prepend(layer)
  return layer
}

const contentOf = (panel: HTMLElement) =>
  [...panel.children].filter((child) => !child.classList.contains('morph-proto__glass-layer')) as HTMLElement[]

/**
 * A stand-in for the button's look (its group and the button in it, unexpanded), laid over the button,
 * beside the panel and under it, to fade in its place: the button itself stays hidden (data-morph-under)
 * all the while. Fading the button's own group would fade the panel with it, as on the top rail, where
 * the panel lies inside the group.
 */
function standInFor(surface: HTMLElement, button: HTMLElement, panel: HTMLElement): HTMLElement {
  const standIn = surface.cloneNode(false) as HTMLElement
  const face = button.cloneNode(true) as HTMLElement
  for (const element of [standIn, face, ...face.querySelectorAll<HTMLElement>('*')]) {
    element.removeAttribute('id')
    element.removeAttribute('data-popover-button')
    element.removeAttribute('data-morph-under')
    element.removeAttribute('aria-expanded')
  }
  standIn.append(face)
  standIn.setAttribute('aria-hidden', 'true')
  standIn.inert = true
  // Measured before it's on the page: until it's placed, it would lie in the group and stretch it.
  const box = surface.getBoundingClientRect()
  standIn.style.position = 'absolute'
  panel.before(standIn)
  const area = (standIn.offsetParent as HTMLElement | null)?.getBoundingClientRect() ?? new DOMRect()
  Object.assign(standIn.style, {
    position: 'absolute',
    margin: '0',
    left: `${box.left - area.left}px`,
    top: `${box.top - area.top}px`,
    width: `${box.width}px`,
    height: `${box.height}px`,
    zIndex: '2',
    pointerEvents: 'none',
  })
  return standIn
}

/** B's springs: opening, a little past its size; closing, straight back into the button. */
const open = springSteps(0.78, 0.45)
const shut = springSteps(1, 0.32)

/**
 * B: the panel lies over its button and its glass grows out of the button's own shape, springing a little
 * past its size, while its content, unscaled, fades in once the glass has nearly reached it. The button
 * fades under it.
 */
function openB(popover: HTMLElement, button: HTMLElement) {
  // Its look is set by its data-morph-proto, as the app rewrites its classes as it closes.
  overButton(popover, button)
  const surface = surfaceOf(button)
  const layer = glassOf(popover)
  const from = surface.getBoundingClientRect()
  const to = popover.getBoundingClientRect()
  const path = glassPath(to, from, buttonRadius(surface), open.steps.map((p) => 1 - p))
  layer.animate(path.moves, { duration: open.duration, easing: 'linear' })
  layer.animate(path.corners, { duration: open.duration, easing: 'linear' })
  for (const child of contentOf(popover)) {
    child.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160, delay: 170, easing: 'ease-out', fill: 'backwards' })
  }
  const standIn = standInFor(surface, button, popover)
  surface.dataset.morphUnder = ''
  standIn
    .animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120, easing: 'ease-out', fill: 'forwards' })
    .finished.then(() => standIn.remove())
}

/**
 * B closing: its content fades first, then its glass shrinks back into the button's shape, and the
 * button's own look fades back in as the glass fades out over it. Played on a copy beside the panel, in
 * the same place on the page, so it looks just as the panel did: the app takes the panel away 120 ms
 * after it closes, sooner than this ends.
 */
function closeB(popover: HTMLElement, opener: HTMLElement | null) {
  const surface = opener && surfaceOf(opener)
  if (!surface || !popover.parentElement) return
  const copy = popover.cloneNode(true) as HTMLElement
  copy.removeAttribute('id')
  copy.classList.remove('rail__popover--leaving')
  copy.setAttribute('aria-hidden', 'true')
  copy.inert = true
  copy.style.pointerEvents = 'none'
  copy.style.animation = 'none'
  for (const inner of copy.querySelectorAll<HTMLElement>('*')) inner.style.animation = 'none'
  popover.parentElement.insertBefore(copy, popover.nextSibling)
  popover.style.visibility = 'hidden'
  copy.scrollTop = popover.scrollTop
  const layer = glassOf(copy)
  const from = copy.getBoundingClientRect()
  const to = surface.getBoundingClientRect()
  for (const child of contentOf(copy)) {
    child.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 70, easing: 'ease-in', fill: 'forwards' })
  }
  // The glass waits for its content to go, so none shows outside it as it shrinks.
  const wait = 50
  const path = glassPath(from, to, buttonRadius(surface), shut.steps)
  const timing: KeyframeAnimationOptions = { duration: shut.duration, delay: wait, easing: 'linear', fill: 'both' }
  layer.animate(path.moves, timing)
  layer.animate(path.corners, timing)
  // The button comes back once the glass is a circle nearly its size.
  const handOff = wait + shut.duration * 0.8
  const fade = 120
  // All timed by the animations themselves, not timers, so a busy page doesn't hold the hand-off up: the
  // button's look comes back as the glass fades out over it. The glass fades itself, not the copy: the
  // copy fading would cut the glass off from what it blurs.
  const standIn = standInFor(surface, opener, copy)
  standIn
    .animate([{ opacity: 0 }, { opacity: 0, offset: handOff / (handOff + fade) }, { opacity: 1 }], {
      duration: handOff + fade,
      easing: 'ease-out',
      fill: 'forwards',
    })
    .finished.then(() => {
      delete surface.dataset.morphUnder
      standIn.remove()
    })
  layer
    .animate([{ opacity: 1 }, { opacity: 0 }], { duration: fade, delay: handOff, easing: 'ease-in', fill: 'forwards' })
    .finished.then(() => copy.remove())
}

function closing(popover: HTMLElement, variant: Variant) {
  // The button it came from: the one of its rail's that morphs.
  const root = popover.closest('.top-rail, .rail')
  const opener = morphed.map((name) => root?.querySelector<HTMLElement>(`[data-popover-button="${name}"]`)).find(Boolean) ?? null
  if (variant === 'B') {
    closeB(popover, opener)
    return
  }
  const to = opener ? boxOf(surfaceOf(opener)) : null
  const from = boxOf(popover)
  const copy = popover.cloneNode(true) as HTMLElement
  Object.assign(copy.style, {
    position: 'fixed',
    left: `${from.left}px`,
    top: `${from.top}px`,
    width: `${from.width}px`,
    height: `${from.height}px`,
    right: 'auto',
    margin: '0',
    animation: 'none',
    zIndex: '50',
    pointerEvents: 'none',
  })
  copy.classList.remove('rail__popover--leaving')
  popover.style.visibility = 'hidden'
  document.body.append(copy)
  const showButton = () => {
    if (opener) delete surfaceOf(opener).dataset.morphUnder
  }
  if (!to) {
    copy.remove()
    showButton()
    return
  }
  if (variant === 'C') {
    copy.style.transformOrigin = `${to.left + to.width / 2 - from.left}px ${to.top + to.height / 2 - from.top}px`
    copy
      .animate(
        [
          { transform: 'scale(1)', opacity: 1, filter: 'blur(0)' },
          { transform: 'scale(0.15)', opacity: 0, filter: 'blur(8px)' },
        ],
        { duration: 220, easing: 'cubic-bezier(0.4, 0, 1, 1)', fill: 'forwards' },
      )
      .finished.then(() => copy.remove())
    return
  }
  copy.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120, easing: 'ease-in', fill: 'forwards' })
  const { element, animation } = shell(popover, from, to, smooth, false)
  animation.finished.then(() => {
    showButton()
    element.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 80 }).finished.then(() => element.remove())
    copy.remove()
  })
}

function watch(variant: Variant): () => void {
  if (variant === 'off') return () => {}
  const seen = new WeakSet<HTMLElement>()
  const closed = new WeakSet<HTMLElement>()
  const check = () => {
    for (const popover of document.querySelectorAll<HTMLElement>('.rail__popover')) {
      const ours = ['top-rail__popover', 'rail__popover--more', 'rail__popover--phone'].some((c) => popover.classList.contains(c))
      if (!ours) continue
      if (popover.classList.contains('rail__popover--leaving')) {
        if (!closed.has(popover) && seen.has(popover)) {
          closed.add(popover)
          closing(popover, variant)
        }
      } else if (!seen.has(popover)) {
        seen.add(popover)
        opened(popover, variant)
      }
    }
  }
  const observer = new MutationObserver(check)
  observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] })
  return () => observer.disconnect()
}

/** The switcher bar, at the left edge halfway down, clear of the menus and the bottom sheets, and the watching for popovers. */
export function MorphMenuPrototype() {
  const [variant, setVariant] = useState<Variant>(readVariant)
  useEffect(() => watch(variant), [variant])
  useEffect(() => {
    const go = (step: number) =>
      setVariant((current) => {
        const next = variants[(variants.indexOf(current) + step + variants.length) % variants.length]
        const url = new URL(window.location.href)
        url.searchParams.set(param, next)
        window.history.replaceState(null, '', url)
        return next
      })
    const key = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement
      if (target.closest('input, textarea, [contenteditable]')) return
      if (event.key === '[') go(-1)
      if (event.key === ']') go(1)
    }
    window.addEventListener('keydown', key)
    ;(window as unknown as { morphProtoGo: typeof go }).morphProtoGo = go
    return () => window.removeEventListener('keydown', key)
  }, [])
  const step = (by: number) => (window as unknown as { morphProtoGo: (n: number) => void }).morphProtoGo(by)
  return createPortal(
    <div className="morph-proto__bar">
      <button type="button" onClick={() => step(-1)} aria-label="Previous variant">
        ‹
      </button>
      <span>
        {variant} · {names[variant]}
      </span>
      <button type="button" onClick={() => step(1)} aria-label="Next variant">
        ›
      </button>
    </div>,
    document.body,
  )
}
