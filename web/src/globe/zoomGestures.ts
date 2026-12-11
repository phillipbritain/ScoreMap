import { Point } from './renderer/geometry'
import type { RendererMap, MapMouseEvent } from './renderer/rendererMap'

/** How far apart the two clicks or taps can be, in screen pixels. */
export const zoomGestureDistance = 12

/**
 * How many times MapLibre's own zooms every zoom goes: a step (the rail's zoom in and out, their keys,
 * a double-click or double tap and a double right-click) is this many zoom levels where MapLibre's is
 * one, and the mouse wheel, a trackpad and a pinch on a touchscreen zoom this many times faster (a pinch
 * otherwise scales the map exactly with the fingers).
 */
export const zoomStep = 2

/** MapLibre's own rates for the mouse wheel and a trackpad (see ScrollZoomHandler). */
const wheelZoomRate = 1 / 450
const trackpadZoomRate = 1 / 100

/** The longest a tap is held, in milliseconds, and the furthest its fingers move, in pixels: MapLibre's own. */
const tapTime = 500
const tapMove = 30

/** The longest between the two clicks or taps of a double, in milliseconds: MapLibre's own. */
const doubleTime = 500

/** Makes the wheel, a trackpad and a pinch zoom as much faster as a zoom step is bigger. */
export function widenZoomRates(map: RendererMap): void {
  map.scrollZoom.setWheelZoomRate(wheelZoomRate * zoomStep)
  map.scrollZoom.setZoomRate(trackpadZoomRate * zoomStep)
  map.touchZoomRotate.setZoomRate(zoomStep)
}

/** Which way a gesture zooms, in zoom steps: in or out. */
export type ZoomDirection = 1 | -1

/** A finger on the screen: the touch's identifier and where it is. */
export interface Finger {
  id: number
  point: Point
}

/**
 * Tells taps on a touchscreen apart, as MapLibre's double-tap zoom does: a double tap with one finger
 * zooms in, and a tap with two fingers zooms out. A tap is held no longer than tapTime and moves no
 * further than tapMove; the two taps of a double come within doubleTime and zoomGestureDistance.
 */
export class TapZooms {
  private touch: { start: number; fingers: Map<number, Point>; most: number; moved: boolean } | undefined
  private lastTap: { time: number; point: Point } | undefined

  /** Fingers touch the screen: `touching` is every finger on it now. */
  start(time: number, touching: readonly Finger[]): void {
    this.touch ??= { start: time, fingers: new Map(), most: 0, moved: false }
    for (const { id, point } of touching) if (!this.touch.fingers.has(id)) this.touch.fingers.set(id, point)
    this.touch.most = Math.max(this.touch.most, touching.length)
  }

  /** Fingers move. */
  move(moving: readonly Finger[]): void {
    const touch = this.touch
    if (!touch) return
    for (const { id, point } of moving) {
      const from = touch.fingers.get(id)
      if (from && from.dist(point) > tapMove) touch.moved = true
    }
  }

  /**
   * Fingers leave the screen, `left` still on it. Once the last one leaves, how to zoom and around
   * where, if the touch made a zoom gesture.
   */
  end(time: number, left: number): { zoom: ZoomDirection; point: Point } | undefined {
    const touch = this.touch
    if (!touch || left > 0) return undefined
    this.touch = undefined
    const lastTap = this.lastTap
    this.lastTap = undefined
    if (touch.moved || time - touch.start > tapTime || touch.most > 2) return undefined
    const points = [...touch.fingers.values()]
    const point = points.reduce((sum, p) => sum.add(p), new Point(0, 0)).div(points.length)
    if (touch.most === 2) return { zoom: -1, point }
    if (lastTap && time - lastTap.time <= doubleTime && lastTap.point.dist(point) <= zoomGestureDistance) return { zoom: 1, point }
    this.lastTap = { time, point }
    return undefined
  }

  /** The browser took the touch over: it's no tap. */
  cancel(): void {
    this.touch = undefined
    this.lastTap = undefined
  }
}

/**
 * Zooms a zoom step around a point on the map on a double-click (out with Shift), two nearby
 * right-clicks (out), a double tap (in) and a tap with two fingers (out), in place of MapLibre's own
 * double-click and double-tap zoom, which must be off. The two clicks or taps of a double are within
 * zoomGestureDistance of each other. Returns a function that stops it.
 */
export function zoomOnDoubleGestures(map: RendererMap, zoom: (direction: ZoomDirection, point: Point) => void): () => void {
  let lastClick: Point | undefined
  let nearbyClicks = false
  const click = ({ originalEvent, point }: MapMouseEvent) => {
    if (originalEvent.button !== 0) return
    nearbyClicks = lastClick !== undefined && lastClick.dist(point) <= zoomGestureDistance
    lastClick = point
  }
  const doubleClick = ({ originalEvent, point }: MapMouseEvent) => {
    originalEvent.preventDefault()
    const nearby = nearbyClicks
    lastClick = undefined
    nearbyClicks = false
    if (nearby) zoom(originalEvent.shiftKey ? -1 : 1, point)
  }

  // Browsers only fire dblclick for the primary button. MapLibre reports secondary clicks as context menus.
  let lastRightClick: { time: number; point: Point } | undefined
  const rightClick = ({ originalEvent, point }: MapMouseEvent) => {
    if (originalEvent.button !== 2 || originalEvent.target !== map.getCanvas()) return
    const time = originalEvent.timeStamp
    const previous = lastRightClick
    if (!previous || time - previous.time > doubleTime || previous.point.dist(point) > zoomGestureDistance) {
      lastRightClick = { time, point }
      return
    }
    lastRightClick = undefined
    zoom(-1, point)
  }

  const taps = new TapZooms()
  const container = map.getCanvasContainer()
  const fingers = (touches: TouchList): Finger[] => {
    const { left, top } = map.getCanvas().getBoundingClientRect()
    return Array.from(touches)
      .filter((touch) => touch.target instanceof Node && container.contains(touch.target))
      .map((touch) => ({ id: touch.identifier, point: new Point(touch.clientX - left, touch.clientY - top) }))
  }
  const touchStart = (event: TouchEvent) => taps.start(event.timeStamp, fingers(event.touches))
  const touchMove = (event: TouchEvent) => taps.move(fingers(event.changedTouches))
  const touchEnd = (event: TouchEvent) => {
    const gesture = taps.end(event.timeStamp, fingers(event.touches).length)
    if (!gesture) return
    // Else the browser follows the taps with clicks, and a double-click.
    event.preventDefault()
    zoom(gesture.zoom, gesture.point)
  }
  const touchCancel = () => taps.cancel()

  map.on('click', click)
  map.on('dblclick', doubleClick)
  map.on('contextmenu', rightClick)
  container.addEventListener('touchstart', touchStart, { capture: true, passive: true })
  container.addEventListener('touchmove', touchMove, { capture: true, passive: true })
  container.addEventListener('touchend', touchEnd, { capture: true })
  container.addEventListener('touchcancel', touchCancel, { capture: true, passive: true })
  return () => {
    map.off('click', click)
    map.off('dblclick', doubleClick)
    map.off('contextmenu', rightClick)
    container.removeEventListener('touchstart', touchStart, true)
    container.removeEventListener('touchmove', touchMove, true)
    container.removeEventListener('touchend', touchEnd, true)
    container.removeEventListener('touchcancel', touchCancel, true)
  }
}
