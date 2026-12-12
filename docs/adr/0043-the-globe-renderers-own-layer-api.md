# The globe renderer's own layer API

ADR-0042 replaced MapLibre GL with a WebGL2 globe renderer of our own, behind a temporary seam shaped like MapLibre's `Map` and its style language (`StyleSpecification`, sources, layers, filters, expressions, feature state, `CustomLayerInterface`). Once `maplibre-gl` was removed (#625), that style language served only as an indirection: the app encoded typed data into GeoJSON `FeatureCollection`s and expression arrays, registered invisible blank images to keep labels clear of score cards and pins, and ran a per-frame `render` listener with `setFeatureState` to fade names near the horizon, only for our renderer to unpack them back into typed draw calls.

## Choices

- **Typed layers replace sources, specs, filters and expressions.** A globe's scene is an ordered list of typed `GlobeLayer` objects, each owning its own data and look directly (`sea`, `fill`, `line`, `circles`, `labels`, `sprites`, `obstacles`, `custom`). Dynamic layers update through typed setters (`setCircles`, `setLabels`, `setSprites`, `setObstacles`, `setMeshUrl`, `setLabelsUrl`) rather than mutating GeoJSON sources or swapping string filters. Zoom-dependent widths and text sizes use a small `{ stops, base }` value instead of expression arrays.
- **First-class obstacles and built-in city dots and horizon fade.**
  - Score cards, card clusters and small pins register screen-space `obstacles` layers in the same collision pass as `labels`, at their exact priority position (above country/state names, below games' city names), replacing invisible `blankImage` symbol layers.
  - City dots are drawn as circles directly by `labels` (`LabelItem.dot`), removing the SDF icon shader path and `cityDotImageData`.
  - Horizon fade is a native option on `labels` (`fadeNearHorizon`), evaluated during label placement from the globe view's foreshortening, removing `setFeatureState`, `querySourceFeatures` and `fadeNearHorizon`.
- **Direct hit-testing.** Pointer clicks and hovers query circle layers with `hitCircles(box, layerIds)` rather than `queryRenderedFeatures` returning `MapGeoJSONFeature`s.
- **Trails stay a lightweight custom WebGL2 hook.** The trail layers (ADR-0010, `trailLayer.ts` and `crowdTrails.ts`) keep a minimal `custom` layer (`onAdd`, `onRemove`, `render`) in the layer stack rather than moving trail-specific route geometry and animation logic into `Painter`.

## Consequences

- `styleSpec.ts`, `expressions.ts` and `blankImage.ts` are removed.
- The renderer's `RendererMap` seam has no MapLibre style, source, filter, feature-state or projection methods left.
- Adding or changing what the globe draws is a typed TypeScript change in the renderer and its caller, with no expression evaluator or GeoJSON round-trip in between.
