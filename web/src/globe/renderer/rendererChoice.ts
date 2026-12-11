// Which renderer draws the globe: MapLibre, the default until the switch, or ours with
// `?globeRenderer=1` (ADR-0042, "How it lands"), which also shows a small badge saying so, with how
// long its frames take to draw and a link back to MapLibre.

import { GlobeRenderer, type GlobeRendererOptions } from './globeRenderer'
import { mapLibreMap } from './mapLibre'
import type { RendererMap } from './rendererMap'

/** The query flag that draws the globe with our renderer. */
const flag = 'globeRenderer'

/** Whether this page asked for our renderer: `?globeRenderer=1`. */
const flagOn = typeof location !== 'undefined' && new URLSearchParams(location.search).get(flag) === '1'

/**
 * Whether this page draws the globe with our renderer: the flag on, or the browser tests' run on our
 * renderer, which defines GLOBE_RENDERER_TESTS (see vite.config.ts): with no VITE_ prefix, no
 * environment variable can set it in a build.
 */
export const globeRendererChosen = flagOn || import.meta.env.GLOBE_RENDERER_TESTS === '1'

/** The map to draw the globe with: ours when chosen (see globeRendererChosen), else MapLibre's. */
export function rendererMap(options: GlobeRendererOptions): RendererMap {
  // MapLibre draws the GeoJSON files themselves.
  const { meshFiles: _, ...mapLibreOptions } = options
  if (!globeRendererChosen) return mapLibreMap(mapLibreOptions)
  const map = new GlobeRenderer(options)
  // Not in the tests, whose pages didn't ask for it.
  if (flagOn) showBadge(map)
  return map
}

function showBadge(map: GlobeRenderer): void {
  const badge = document.createElement('div')
  badge.className = 'globe-renderer-badge'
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
  url.searchParams.delete(flag)
  back.href = url.toString()
  badge.append(text, back)
  document.body.append(badge)
  let last = { frames: 0, drawMs: 0, at: performance.now() }
  const update = () => {
    const now = performance.now()
    const frames = map.stats.frames - last.frames
    const drawMs = map.stats.drawMs - last.drawMs
    const fps = (frames * 1000) / (now - last.at)
    text.textContent = `${innerWidth < 600 ? 'Ours' : 'Our renderer'} · ${fps.toFixed(0)} fps · draw ${(frames ? drawMs / frames : 0).toFixed(2)} ms · ${map.stats.lastSymbols} names`
    last = { frames: map.stats.frames, drawMs: map.stats.drawMs, at: now }
  }
  update()
  const timer = setInterval(update, 1000)
  map.on('remove', () => {
    clearInterval(timer)
    badge.remove()
  })
}
