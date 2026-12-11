// The renderer the globe's browser tests run on: MapLibre's, or ours in their run on our renderer
// (`browser-our-renderer` in vite.config.ts), until the switch drops MapLibre's (ADR-0042).

import { GlobeRenderer } from './renderer/globeRenderer'
import { mapLibreMap, MapLibreMapClass, type MapLibreOptions } from './renderer/mapLibre'
import { globeRendererChosen } from './renderer/rendererChoice'
import type { RendererMap } from './renderer/rendererMap'

/** Whether these tests run on our renderer. */
const onOurRenderer = globeRendererChosen

/** A map on the renderer under test, with a style to start with if given, as the tests make one. */
export function testedMap({ style, ...options }: MapLibreOptions): RendererMap {
  if (!onOurRenderer) return mapLibreMap({ style, ...options })
  const map = new GlobeRenderer(options)
  if (style) map.setStyle(style)
  return map
}

/** What every map on the renderer under test inherits, for the tests that spy on its methods. */
export const testedMapPrototype = (onOurRenderer ? GlobeRenderer : MapLibreMapClass).prototype as unknown as RendererMap
