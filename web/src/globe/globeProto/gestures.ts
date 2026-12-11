// PROTOTYPE (?globeProto=1): ScoreMap's own globe renderer, measured against MapLibre. Throwaway.
//
// The globe's own pointer, wheel and key handling, as MapLibre's handlers do it for ScoreMap: drag to
// turn the globe, with a coast after letting go; the wheel and a trackpad zoom around the pointer; two
// fingers pinch-zoom and turn it; arrow keys turn it and +/- zoom; clicks that weren't drags are the
// map's clicks. The app's own double-click, double-tap and right-click zooms (zoomGestures.ts) sit on
// top, as they do on MapLibre.

import type { ProtoMap } from './map'

// How far a press may move before it's a drag, not a click: MapLibre's clickTolerance.
const clickTolerance = 3
// How long the wheel's zoom eases over, in milliseconds.
const wheelEase = 200

interface Pointer {
  id: number
  x: number
  y: number
}

export class Gestures {
  private readonly map: ProtoMap
  private readonly element: HTMLElement
  private readonly controller = new AbortController()
  private readonly pointers = new Map<number, Pointer>()
  private dragging = false
  private pressedAt: { x: number; y: number } | null = null
  private pinch: { distance: number; zoom: number } | null = null
  private recent: { t: number; x: number; y: number }[] = []
  private wheel: { total: number; done: number; start: number; around: { x: number; y: number }; frame: number } | null = null

  constructor(map: ProtoMap, element: HTMLElement) {
    this.map = map
    this.element = element
    const { signal } = this.controller
    element.addEventListener('pointerdown', this.down, { signal })
    window.addEventListener('pointermove', this.move, { signal })
    window.addEventListener('pointerup', this.up, { signal })
    window.addEventListener('pointercancel', this.up, { signal })
    element.addEventListener('wheel', this.wheelTurned, { signal, passive: false })
    element.addEventListener('click', (event) => this.map.fireMouse('click', event), { signal })
    element.addEventListener('dblclick', (event) => this.map.fireMouse('dblclick', event), { signal })
    element.addEventListener('contextmenu', (event) => {
      event.preventDefault()
      this.map.fireMouse('contextmenu', event)
    }, { signal })
    element.addEventListener('mousemove', (event) => {
      if (!this.dragging) this.map.fireMouse('mousemove', event)
    }, { signal })
    element.addEventListener('keydown', this.key, { signal })
  }

  active(): boolean {
    return this.dragging || this.pinch !== null || this.wheel !== null
  }

  zooming(): boolean {
    return this.pinch !== null || this.wheel !== null
  }

  destroy(): void {
    this.controller.abort()
    if (this.wheel) cancelAnimationFrame(this.wheel.frame)
  }

  private readonly down = (event: PointerEvent): void => {
    if (event.pointerType === 'mouse' && event.button !== 0) return
    this.map.stop()
    this.pointers.set(event.pointerId, { id: event.pointerId, x: event.clientX, y: event.clientY })
    if (this.pointers.size === 1) {
      this.pressedAt = { x: event.clientX, y: event.clientY }
      this.recent = [{ t: event.timeStamp, x: event.clientX, y: event.clientY }]
    }
    if (this.pointers.size === 2) this.pinch = { distance: this.spread(), zoom: this.map.getZoom() }
  }

  private readonly move = (event: PointerEvent): void => {
    const pointer = this.pointers.get(event.pointerId)
    if (!pointer) return
    const before = this.centroid()
    const spreadBefore = this.spread()
    pointer.x = event.clientX
    pointer.y = event.clientY
    if (!this.dragging && this.pressedAt && Math.hypot(event.clientX - this.pressedAt.x, event.clientY - this.pressedAt.y) <= clickTolerance) return
    if (!this.dragging) {
      this.dragging = true
      this.element.classList.add('maplibregl-dragging')
    }
    const after = this.centroid()
    const data = { originalEvent: event }
    this.map.panPixels(after.x - before.x, after.y - before.y, data)
    if (this.pinch && this.pointers.size >= 2 && spreadBefore > 0) {
      const ratio = this.spread() / spreadBefore
      this.map.zoomAt(this.map.getZoom() + Math.log2(ratio), this.map.pointOf({ clientX: after.x, clientY: after.y }), data)
    }
    this.map.gestureMoved(data)
    this.recent.push({ t: event.timeStamp, x: after.x, y: after.y })
    while (this.recent.length > 2 && event.timeStamp - this.recent[0].t > 160) this.recent.shift()
  }

  private readonly up = (event: PointerEvent): void => {
    if (!this.pointers.has(event.pointerId)) return
    this.pointers.delete(event.pointerId)
    if (this.pointers.size === 1) {
      // From a pinch to one finger: carry on dragging from where it is, without a jump.
      this.pinch = null
      const [left] = this.pointers.values()
      this.recent = [{ t: event.timeStamp, x: left.x, y: left.y }]
      return
    }
    if (this.pointers.size > 0) return
    this.pinch = null
    this.pressedAt = null
    if (!this.dragging) return
    this.dragging = false
    this.element.classList.remove('maplibregl-dragging')
    // The click the browser sends after a drag isn't a click on the globe or a score card.
    const swallow = (click: Event) => {
      click.stopPropagation()
      click.preventDefault()
    }
    window.addEventListener('click', swallow, { capture: true, once: true })
    setTimeout(() => window.removeEventListener('click', swallow, true), 0)
    const first = this.recent[0]
    const last = this.recent[this.recent.length - 1]
    const seconds = (last.t - first.t) / 1000
    const still = event.timeStamp - last.t > 60
    if (seconds <= 0 || still) this.map.finishGesture({ originalEvent: event })
    else this.map.coast((last.x - first.x) / seconds, (last.y - first.y) / seconds, { originalEvent: event })
  }

  private centroid(): { x: number; y: number } {
    let x = 0
    let y = 0
    for (const p of this.pointers.values()) {
      x += p.x
      y += p.y
    }
    const n = Math.max(1, this.pointers.size)
    return { x: x / n, y: y / n }
  }

  private spread(): number {
    const [a, b] = [...this.pointers.values()]
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0
  }

  /** MapLibre's scroll zoom: a mouse wheel's notches ease, a trackpad's small deltas follow at once. */
  private readonly wheelTurned = (event: WheelEvent): void => {
    event.preventDefault()
    this.map.stop()
    let delta = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? event.deltaY * 40 : event.deltaY
    if (event.shiftKey && delta) delta /= 4
    const isWheel = delta !== 0 && delta % 4.000244140625 === 0
    const rate = isWheel || Math.abs(delta) > 4.000244140625 ? this.map.scrollZoom.wheelZoomRate : this.map.scrollZoom.zoomRate
    let scale = 2 / (1 + Math.exp(-Math.abs(delta * rate)))
    if (delta < 0 && scale !== 0) scale = 1 / scale
    const around = this.map.pointOf(event)
    const data = { originalEvent: event }
    // What's left of the last turn's zoom, and this one's: applied a little each frame, as the
    // turning keeps the globe's size by changing the zoom with the latitude (see ProtoMap.panPixels).
    const left = this.wheel ? this.wheel.total * (1 - this.wheel.done) : 0
    if (this.wheel) cancelAnimationFrame(this.wheel.frame)
    const wheel = { total: left - Math.log2(scale), done: 0, start: performance.now(), around, frame: 0 }
    this.wheel = wheel
    const step = () => {
      const t = Math.min(1, (performance.now() - wheel.start) / wheelEase)
      const k = 1 - (1 - t) ** 3
      this.map.zoomAt(this.map.getZoom() + wheel.total * (k - wheel.done), wheel.around, data)
      wheel.done = k
      this.map.gestureMoved(data)
      if (t < 1) wheel.frame = requestAnimationFrame(step)
      else {
        this.wheel = null
        this.map.finishGesture(data)
      }
    }
    step()
  }

  /** MapLibre's keyboard: arrows turn the globe 100 pixels, + and - zoom a step. */
  private readonly key = (event: KeyboardEvent): void => {
    if (!this.map.keyboard.enabled || event.altKey || event.ctrlKey || event.metaKey) return
    const data = { originalEvent: event }
    const zoomBy = (by: number) => this.map.easeTo({ zoom: this.map.getZoom() + by, duration: 300 }, data)
    switch (event.key) {
      case '=':
      case '+':
        zoomBy(event.shiftKey ? 2 : 1)
        break
      case '-':
      case '_':
        zoomBy(event.shiftKey ? -2 : -1)
        break
      case 'ArrowLeft':
        this.map.panBy([-100, 0], { duration: 300 }, data)
        break
      case 'ArrowRight':
        this.map.panBy([100, 0], { duration: 300 }, data)
        break
      case 'ArrowUp':
        this.map.panBy([0, -100], { duration: 300 }, data)
        break
      case 'ArrowDown':
        this.map.panBy([0, 100], { duration: 300 }, data)
        break
      default:
        return
    }
    event.preventDefault()
  }
}
