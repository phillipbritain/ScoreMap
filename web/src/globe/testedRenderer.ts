// The renderer the globe's browser tests run on: MapLibre's, or ours in their run on our renderer
// (`browser-our-renderer` in vite.config.ts), until the switch drops MapLibre's (ADR-0042).

import { it } from 'vitest'
import { GlobeRenderer } from './renderer/globeRenderer'
import { mapLibreMap, MapLibreMapClass, type MapLibreOptions } from './renderer/mapLibre'
import { globeRendererChosen } from './renderer/rendererChoice'
import type { RendererMap } from './renderer/rendererMap'

/** Whether these tests run on our renderer. */
export const onOurRenderer = globeRendererChosen

/** A map on the renderer under test, with a style to start with if given, as the tests make one. */
export function testedMap({ style, ...options }: MapLibreOptions): RendererMap {
  if (!onOurRenderer) return mapLibreMap({ style, ...options })
  const map = new GlobeRenderer(options)
  if (style) map.setStyle(style)
  return map
}

/** What every map on the renderer under test inherits, for the tests that spy on its methods. */
export const testedMapPrototype = (onOurRenderer ? GlobeRenderer : MapLibreMapClass).prototype as unknown as RendererMap

/**
 * `it` for a test our renderer fails until the issue named is done: on our renderer it's expected to
 * fail, so once the issue's fix makes it pass it fails, and the fix takes this off. On MapLibre's, plain `it`.
 */
export function itUntilOurRendererFixes(_issue: number): typeof it | typeof it.fails {
  return onOurRenderer ? it.fails : it
}
