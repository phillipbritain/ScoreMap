// A page element pinned to a place on the globe, as MapLibre's Marker was (the score cards and pin
// pulses): only what the app calls. Placed on each camera move, and faded where the globe hides its
// place, as MapLibre's was.

import { LngLat, type LngLatLike, type PointLike } from './geometry'
import { GlobeRenderer } from './globeRenderer'
import type { RendererMap } from './rendererMap'

export interface MarkerOptions {
  element?: HTMLElement
  anchor?: 'center' | 'top' | 'bottom' | 'left' | 'right' | 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right'
  subpixelPositioning?: boolean
}

const anchorTranslate: Record<string, string> = {
  center: 'translate(-50%,-50%)',
  top: 'translate(-50%,0)',
  'top-left': 'translate(0,0)',
  'top-right': 'translate(-100%,0)',
  bottom: 'translate(-50%,-100%)',
  'bottom-left': 'translate(0,-100%)',
  'bottom-right': 'translate(-100%,-100%)',
  left: 'translate(0,-50%)',
  right: 'translate(-100%,-50%)',
}

export class Marker {
  private readonly element: HTMLElement
  private readonly anchor: string
  private readonly subpixel: boolean
  private lngLat = new LngLat(0, 0)
  private offset: [number, number] = [0, 0]
  private map: GlobeRenderer | null = null

  constructor(options: MarkerOptions = {}) {
    this.element = options.element ?? document.createElement('div')
    this.element.classList.add('globe-renderer-marker')
    this.anchor = options.anchor ?? 'center'
    this.subpixel = options.subpixelPositioning ?? false
  }

  setLngLat(lngLat: LngLatLike): this {
    this.lngLat = LngLat.convert(lngLat)
    this.update()
    return this
  }

  getLngLat(): LngLat {
    return this.lngLat
  }

  setOffset(offset: PointLike): this {
    this.offset = Array.isArray(offset) ? [offset[0], offset[1]] : [(offset as { x: number }).x, (offset as { y: number }).y]
    this.update()
    return this
  }

  getElement(): HTMLElement {
    return this.element
  }

  addTo(map: RendererMap): this {
    // The app's only map is our renderer's: the seam's type keeps the renderer's own out of the app.
    if (!(map instanceof GlobeRenderer)) throw new Error('A marker goes on a GlobeRenderer')
    this.remove()
    this.map = map
    map.getCanvasContainer().appendChild(this.element)
    map.on('move', this.update)
    map.on('moveend', this.update)
    map.on('idle', this.update)
    this.update()
    return this
  }

  remove(): this {
    if (this.map) {
      this.map.off('move', this.update)
      this.map.off('moveend', this.update)
      this.map.off('idle', this.update)
      this.map = null
    }
    this.element.remove()
    return this
  }

  /** Where it's to be written, worked out now, written once per frame (see GlobeRenderer.writeMarker). */
  private next = { transform: '', opacity: '' }

  private readonly update = (event?: { type: string }): void => {
    if (!this.map) return
    const { x: px, y: py, behind } = this.map.placeOnScreen(this.lngLat.lng, this.lngLat.lat)
    let x = px + this.offset[0]
    let y = py + this.offset[1]
    if (!this.subpixel && event?.type !== 'move') {
      x = Math.round(x)
      y = Math.round(y)
    }
    this.next = { transform: `${anchorTranslate[this.anchor]} translate(${x}px, ${y}px) rotateX(0deg) rotateZ(0deg)`, opacity: behind ? '0.2' : '1' }
    this.map.writeMarker(this.write)
  }

  private written = { transform: '', opacity: '' }

  private readonly write = (): void => {
    const { transform, opacity } = this.next
    if (transform !== this.written.transform) this.element.style.transform = transform
    if (opacity !== this.written.opacity) this.element.style.opacity = opacity
    this.written = this.next
  }
}
