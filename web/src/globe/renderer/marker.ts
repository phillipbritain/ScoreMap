// A page element pinned to a place on the globe, as MapLibre's Marker is (the score cards and pin
// pulses): only what the app calls. `Marker` here is MapLibre's on a MapLibre map and our renderer's
// on a GlobeRenderer, so the app's modules need only import it from here.

import { LngLat, type LngLatLike, type PointLike } from './geometry'
import { GlobeRenderer } from './globeRenderer'
import { mapLibreMarker, type MarkerOptions } from './mapLibre'
import type { RendererMap } from './rendererMap'

/** What a marker of either renderer does for the app. */
export interface PlacedMarker {
  setLngLat(lngLat: LngLatLike): this
  getLngLat(): LngLat
  setOffset(offset: PointLike): this
  getElement(): HTMLElement
  addTo(map: RendererMap): this
  remove(): this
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

/** Our renderer's marker: placed on each camera move, faded where the globe hides its place, as MapLibre's. */
class GlobeRendererMarker implements PlacedMarker {
  private readonly element: HTMLElement
  private readonly anchor: string
  private readonly subpixel: boolean
  private lngLat = new LngLat(0, 0)
  private offset: [number, number] = [0, 0]
  private map: GlobeRenderer | null = null

  constructor(options: MarkerOptions = {}) {
    this.element = options.element ?? document.createElement('div')
    this.element.classList.add('maplibregl-marker')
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

  addTo(map: GlobeRenderer): this {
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

/** MapLibre's Marker on a MapLibre map, our renderer's on a GlobeRenderer. */
export class Marker {
  private readonly options: MarkerOptions
  private inner: PlacedMarker | null = null
  private lngLat: LngLatLike = [0, 0]
  private offset: PointLike = [0, 0]

  constructor(options: MarkerOptions = {}) {
    this.options = options
  }

  setLngLat(lngLat: LngLatLike): this {
    this.lngLat = lngLat
    this.inner?.setLngLat(lngLat)
    return this
  }

  getLngLat(): LngLat {
    return LngLat.convert(this.inner ? this.inner.getLngLat() : this.lngLat)
  }

  setOffset(offset: PointLike): this {
    this.offset = offset
    this.inner?.setOffset(offset)
    return this
  }

  getElement(): HTMLElement {
    return this.inner?.getElement() ?? this.options.element!
  }

  addTo(map: RendererMap): this {
    const inner = map instanceof GlobeRenderer ? new GlobeRendererMarker(this.options) : mapLibreMarker(this.options)
    this.inner = inner.setLngLat(this.lngLat).setOffset(this.offset).addTo(map)
    return this
  }

  remove(): this {
    this.inner?.remove()
    return this
  }
}
