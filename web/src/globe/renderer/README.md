# The globe's renderer

What draws the globe: MapLibre GL, the default, or our own WebGL2 renderer with `?globeRenderer=1`, which replaces it ([ADR-0042](../../../../docs/adr/0042-a-globe-renderer-of-our-own-in-place-of-maplibre-gl.md): why, its choices, and how it lands). With the flag on, a badge at the top shows our renderer's frame rate and draw time, and links back to MapLibre.

## How it fits in

The app holds a `RendererMap` (`rendererMap.ts`): the part of MapLibre's `Map` it calls, with the same names and behavior, and no more. `GlobeMap` gets one from `rendererMap` (`rendererChoice.ts`), which picks by the flag, and the rest of the app runs on it unchanged: the style from `globeStyle`, the place names, the pins, clusters and trails, the card layout, the horizon and the score cards. Score cards and pin pulses take their `Marker` from `marker.ts`, MapLibre's on a MapLibre map and ours on a `GlobeRenderer`.

The types the app passes are our own, written for just what our renderer draws, so using anything else is a type error: `LngLat`, `Point` and `LngLatBounds` (`geometry.ts`), and the style's sources, layers, filters and expressions (`styleSpec.ts`). MapLibre reads the same values on its path. The few properties MapLibre draws and ours leaves out, kept so MapLibre's path looks as it did, say so in `styleSpec.ts`.

`mapLibre.ts` is the MapLibre path, and the only module that imports `maplibre-gl`. Our renderer still names its page elements with MapLibre's classes (`maplibregl-map`, `maplibregl-canvas`, `maplibregl-marker`), as the app's CSS and the browser tests look for them, and leans on MapLibre's CSS for them, until the switch.

| File | What it does |
| --- | --- |
| `rendererMap.ts` | The seam: `RendererMap`, its events and options |
| `geometry.ts`, `styleSpec.ts` | The types the app passes it |
| `rendererChoice.ts` | The flag, and the badge |
| `mapLibre.ts` | The MapLibre path |
| `globeRenderer.ts` | Our renderer as a `RendererMap`: camera moves (`jumpTo`, `easeTo`, `flyTo`, `cameraForBounds`...), events, frame loop |
| `projection.ts` | MapLibre's globe camera, to the hundredth of a pixel: radius, camera height (fov 36.87°), what faces the camera, project and unproject |
| `meshes.ts` | Natural Earth polygons cut into 2° cells and triangulated with earcut; lines split to 1° |
| `painter.ts` | WebGL2: the sea, fills, lines (instanced, antialiased, dashed, one stencil per layer), circles (MapLibre's shader) and sprites |
| `labels.ts` | Names as sprites in an atlas; collision grid |
| `spriteCache.ts` | Which sprite a name is drawn from: written at the size it's shown, within a frame's budget |
| `style.ts` | The style: sources, layers, filters, feature state, symbol placement as MapLibre does it (top layer first, sort keys, overlap, perspective scaling) |
| `expressions.ts` | The style expressions the app uses |
| `gestures.ts` | Drag, wheel, pinch, inertia, keyboard, clicks |
| `marker.ts` | Score cards and pulses as page elements, one transform write each per frame, at the end of it |

## Robustness

What our renderer copes with, each said more fully where it's done:

- A lost GPU context, waited out and everything put back on the GPU when it returns (`globeRenderer.ts`, `style.ts`).
- A new pixel ratio, from a window moved to another screen or the browser's zoom: the canvas sized and the names written again for it (`globeRenderer.ts`).
- A resize, as a move as MapLibre's is, or within the move going on, drawn again in the same frame (`globeRenderer.ts`).
- `queryRenderedFeatures` on circle and symbol layers, the only types the app queries (`style.ts`).
- Names kept sharp through a zoom (`spriteCache.ts`, `labels.ts`).

Left out, as nothing in the app or its browser tests uses them: `loaded()`, the `zoom` and `data` events, and querying fill or line layers. Unprojecting a point off the globe gives the nearest place on its rim, as before: what the app needs of a double-click in the sky (`GlobeMap.zoomAround`), whose place projects back away from the click, so it holds nothing still.

## Measuring

The scripts are in `perf/`, with MapLibre's own runs on `main` after #618 in `perf/baseline/`. Build with `npx vite build --sourcemap` in `web/` (`profile.mjs` attributes time through the source map), serve the build with `npx vite preview --port 4799` while a run's server has the worldwide scenario going (preview proxies `/api` and `/hubs` as the dev server does), then from `web/`:

- `node src/globe/renderer/perf/profile.mjs dist <url> <cpu slowdown>`: frame times and main-thread time per second, and script time per module, for idle, a pan and a zoom.
- `node src/globe/renderer/perf/trace.mjs <url> <cpu slowdown>`: the browser's rendering phases on the main thread during a pan.
- `node src/globe/renderer/perf/trace-msgs.mjs <url> <cpu slowdown>`: the same, with the messages posted to MapLibre's worker counted.

Add `?globeRenderer=1` to the URL for our renderer. ADR-0042 has the numbers it was chosen on.

## Still to do before the switch

- Land, lakes and lines built ahead of time, not on the main thread at load (380 ms at 4×): #620.
- The camera's moves matched to MapLibre's (the fly curve, inertia, the zoomed-out latitude limit, 85.05° against MapLibre's about 88.9°), with Node tests: #622.
- The browser tests (ADR-0008) run on our renderer as well as MapLibre: #623.
- No halo blur. Not checked: a real phone, Safari, Firefox.
