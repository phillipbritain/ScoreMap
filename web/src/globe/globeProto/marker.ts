// PROTOTYPE (?globeProto=1): ScoreMap's own globe renderer, measured against MapLibre. Throwaway.
//
// A page element pinned to a place on the globe, as MapLibre's Marker is (the score cards and pin
// pulses): only what the app calls. `Marker` here is MapLibre's on a MapLibre map and the prototype's
// on a ProtoMap, so the app's modules need only import it from here.

import { LngLat, Marker as MapLibreMarker, type LngLatLike, type Map as MapLibreMap, type MarkerOptions, type PointLike } from 'maplibre-gl'
import { ProtoMap } from './map'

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

/** The prototype's marker: placed on each camera move, faded where the globe hides its place, as MapLibre's. */
export class ProtoMarker {
  private readonly element: HTMLElement
  private readonly anchor: string
  private readonly subpixel: boolean
  private lngLat = new LngLat(0, 0)
  private offset: [number, number] = [0, 0]
  private map: ProtoMap | null = null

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

  addTo(map: ProtoMap): this {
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

  /** Where it's to be written, worked out now, written once per frame (see ProtoMap.writeMarker). */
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

/** MapLibre's Marker on a MapLibre map, the prototype's on a ProtoMap. */
export class Marker {
  private readonly options: MarkerOptions
  private inner: MapLibreMarker | ProtoMarker | null = null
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
    return this.inner ? this.inner.getLngLat() : LngLat.convert(this.lngLat)
  }

  setOffset(offset: PointLike): this {
    this.offset = offset
    this.inner?.setOffset(offset)
    return this
  }

  getElement(): HTMLElement {
    return this.inner?.getElement() ?? this.options.element!
  }

  addTo(map: MapLibreMap | ProtoMap): this {
    this.inner =
      map instanceof ProtoMap
        ? new ProtoMarker(this.options).setLngLat(this.lngLat).setOffset(this.offset).addTo(map)
        : new MapLibreMarker(this.options).setLngLat(this.lngLat).setOffset(this.offset).addTo(map)
    return this
  }

  remove(): this {
    this.inner?.remove()
    return this
  }
}
