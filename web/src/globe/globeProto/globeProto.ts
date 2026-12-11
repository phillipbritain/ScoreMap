// PROTOTYPE (?globeProto=1): ScoreMap's own globe renderer, measured against MapLibre. Throwaway.
//
// The URL param that draws the globe with the prototype renderer (ProtoMap) in place of MapLibre, and
// a small badge saying so, with how long its frames take to draw and a link back to MapLibre.

import type { Map as MapLibreMap } from 'maplibre-gl'
import { ProtoMap, type ProtoMapOptions } from './map'

/** Whether this page draws the globe with the prototype renderer: `?globeProto=1`. */
export const globeProtoOn = typeof location !== 'undefined' && new URLSearchParams(location.search).get('globeProto') === '1'

/** The prototype's map, typed as MapLibre's for the app, which calls only what ProtoMap has. */
export function protoMap(options: ProtoMapOptions): MapLibreMap {
  const map = new ProtoMap(options)
  showBadge(map)
  return map as unknown as MapLibreMap
}

function showBadge(map: ProtoMap): void {
  const badge = document.createElement('div')
  badge.className = 'globe-proto-badge'
  Object.assign(badge.style, {
    position: 'fixed',
    // Clear of the top buttons at phone width, and of the bottom sheets.
    top: `calc(env(safe-area-inset-top, 0px) + ${innerWidth < 600 ? 84 : 6}px)`,
    left: '50%',
    transform: 'translateX(-50%)',
    zIndex: '1000',
    padding: '3px 10px',
    borderRadius: '999px',
    background: 'rgba(6, 16, 31, 0.85)',
    border: '1px solid rgba(135, 180, 235, 0.45)',
    color: '#dbe5f2',
    font: '500 11px/1.4 "Open Sans Variable", sans-serif',
    whiteSpace: 'nowrap',
    pointerEvents: 'auto',
  } satisfies Partial<CSSStyleDeclaration>)
  const text = document.createElement('span')
  const back = document.createElement('a')
  back.textContent = 'MapLibre'
  back.style.color = '#73aff5'
  back.style.marginLeft = '8px'
  const url = new URL(location.href)
  url.searchParams.delete('globeProto')
  back.href = url.toString()
  badge.append(text, back)
  document.body.append(badge)
  let last = { frames: 0, drawMs: 0, at: performance.now() }
  const update = () => {
    const now = performance.now()
    const frames = map.stats.frames - last.frames
    const drawMs = map.stats.drawMs - last.drawMs
    const fps = (frames * 1000) / (now - last.at)
    text.textContent = `${innerWidth < 600 ? 'Proto' : 'Prototype renderer'} · ${fps.toFixed(0)} fps · draw ${(frames ? drawMs / frames : 0).toFixed(2)} ms · ${map.stats.lastSymbols} names`
    last = { frames: map.stats.frames, drawMs: map.stats.drawMs, at: now }
  }
  update()
  const timer = setInterval(update, 1000)
  map.on('remove', () => {
    clearInterval(timer)
    badge.remove()
  })
}
