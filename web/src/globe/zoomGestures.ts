import type { HandlerResult, Map as MapLibreMap, MapMouseEvent } from 'maplibre-gl'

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

/**
 * Makes MapLibre's built-in zooms by double-click, double tap, scroll and pinch go as far as a zoom step:
 * they zoom one level at a time, and the wheel, trackpad and pinch at MapLibre's own rates.
 */
export function widenZoomSteps(map: MapLibreMap): void {
  const { _clickZoom: click, _tapZoom: tap } = map.doubleClickZoom
  // The handlers zoom one level from the zoom their camera has asked for, which may be mid-move.
  const widen = (zoom: () => HandlerResult | void): HandlerResult | void => {
    const from = click._camera.proposedProjectedCamera.zoom
    const result = zoom()
    const to = result?.easeTo?.zoom
    if (!result?.easeTo || to === undefined) return result
    return { ...result, easeTo: { ...result.easeTo, zoom: from + (to - from) * zoomStep } }
  }
  const dblclick = click.dblclick.bind(click)
  click.dblclick = (...args) => widen(() => dblclick(...args))
  const touchend = tap.touchend.bind(tap)
  tap.touchend = (...args) => widen(() => touchend(...args))
  map.scrollZoom.setWheelZoomRate(wheelZoomRate * zoomStep)
  map.scrollZoom.setZoomRate(trackpadZoomRate * zoomStep)
  map.touchZoomRotate.setZoomRate(zoomStep)
}

/** Gives MapLibre's built-in double-click and double-tap zoom the same proximity as double-right-click. */
export function constrainDoubleClickZoom(map: MapLibreMap): () => void {
  let lastClick: MapMouseEvent['point'] | undefined
  let nearbyClicks = false
  const rememberClick = ({ originalEvent, point }: MapMouseEvent) => {
    if (originalEvent.button !== 0) return
    nearbyClicks = lastClick !== undefined && lastClick.dist(point) <= zoomGestureDistance
    lastClick = point
  }
  const checkDoubleClick = (event: MapMouseEvent) => {
    if (!nearbyClicks) event.preventDefault()
    lastClick = undefined
    nearbyClicks = false
  }

  let lastTouch: Touch | undefined
  const checkTap = ({ touches }: TouchEvent) => {
    const touch = touches.length === 1 ? touches[0] : undefined
    if (touch && lastTouch && Math.hypot(touch.clientX - lastTouch.clientX, touch.clientY - lastTouch.clientY) > zoomGestureDistance) {
      // Reset the tap recognizer before MapLibre sees the new touch. Other touch handlers can still
      // use it for a pan or pinch, and this touch can start a new double tap.
      map.doubleClickZoom._tapZoom.touchcancel()
    }
    lastTouch = touch
  }
  const canvas = map.getCanvasContainer()
  canvas.addEventListener('touchstart', checkTap, { capture: true, passive: true })
  map.on('click', rememberClick)
  map.on('dblclick', checkDoubleClick)
  return () => {
    canvas.removeEventListener('touchstart', checkTap, true)
    map.off('click', rememberClick)
    map.off('dblclick', checkDoubleClick)
  }
}
