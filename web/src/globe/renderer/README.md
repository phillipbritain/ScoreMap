# The globe's renderer

What draws the globe: our own WebGL2 renderer, in place of MapLibre GL since #625 ([ADR-0042](../../../../docs/adr/0042-a-globe-renderer-of-our-own-in-place-of-maplibre-gl.md): why, its choices, and how it landed).

## How it fits in

The app holds a `RendererMap` (`rendererMap.ts`): the part of MapLibre's `Map` it called, with the same names and behavior, and no more. `GlobeMap` makes a `GlobeRenderer` and holds it as one, and the rest of the app runs on it: the style from `globeStyle`, the place names, the pins, clusters and trails, the card layout, the horizon and the score cards. Score cards and pin pulses take their `Marker` from `marker.ts`.

The types the app passes are our own, written for just what our renderer draws, so using anything else is a type error: `LngLat`, `Point` and `LngLatBounds` (`geometry.ts`), and the style's sources, layers, filters and expressions (`styleSpec.ts`), still in MapLibre's style language until it's replaced by an API of our own (ADR-0042).

The page elements are named `globe-renderer` (the map's container), `globe-renderer-canvas-container`, `globe-renderer-canvas` and `globe-renderer-marker`, styled by `globeRenderer.css` as MapLibre's stylesheet styled its own.

| File | What it does |
| --- | --- |
| `rendererMap.ts` | The seam: `RendererMap`, its events and options |
| `geometry.ts`, `styleSpec.ts` | The types the app passes it |
| `globeRenderer.ts` | Our renderer as a `RendererMap`: the camera, events, frame loop; `globeRenderer.css` for its page elements |
| `cameraMotion.ts` | The camera's moves as MapLibre's globe makes them: eases, the fly curve, the coast after a drag, the keyboard's steps, `cameraForBounds`. Its Node tests replay the app's moves against MapLibre's own results in `mapLibreCamera.json` (cases in `mapLibreCameraCases.ts`), recorded by running MapLibre's camera in Node before the switch (`mapLibreCameraCases.ts` says how to record a new case) |
| `projection.ts` | MapLibre's globe camera, to the hundredth of a pixel: radius, camera height (fov 36.87°), what faces the camera, project and unproject |
| `meshes.ts` | The land, lakes and lines, read from the mesh files built ahead of time beside Natural Earth's (`npm run globe-meshes`, `web/scripts/globeMeshes.ts`: polygons cut into 2° cells and triangulated with earcut, lines split to 1°), which the renderer fetches in place of the GeoJSON files (`globeMeshFiles` in `globeStyle.ts`) |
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

The scripts are in `perf/`, with MapLibre's own runs on `main` after #618, before the switch, in `perf/baseline/`. Build with `npx vite build --sourcemap` in `web/` (`profile.mjs` attributes time through the source map), serve the build with `npx vite preview --port 4799` while a run's server has the worldwide scenario going (preview proxies `/api` and `/hubs` as the dev server does), then from `web/`:

- `node src/globe/renderer/perf/profile.mjs dist <url> <cpu slowdown>`: frame times and main-thread time per second, and script time per module, for idle, a pan and a zoom.
- `node src/globe/renderer/perf/trace.mjs <url> <cpu slowdown>`: the browser's rendering phases on the main thread during a pan, whole and their own time, which splits the profile's "(program)" into what the browser was doing.
- `node src/globe/renderer/perf/load.mjs <url> <cpu slowdown> <runs>`: on a dev run (it reads `window.scoremap`), how long the mesh files take to read and each fill and line layer to upload, on the main thread, with the CPU slowed from the start.

ADR-0042 has the numbers it was chosen on. `GlobeRenderer.stats` counts frames, their draw time and what they drew, to read from the console (`window.scoremap.map` on a dev run).

## Still to do

- The camera's limit on latitude: 85.05° where MapLibre lets a zoomed-out globe reach about 88.9°. Matching it is the owner's call.
- Our own approximations of MapLibre's gestures, not yet matched: the drag (MapLibre turns the globe by a quaternion, slowing near the poles and the horizon), and the wheel and pinch zooming around the pointer (MapLibre blends toward a heuristic far from the center and near the horizon), with no coast of the zoom after a pinch, where MapLibre's glides on. A held arrow key's repeats are separate eases, each with its own move events, where MapLibre's run on as one.
- No halo blur.
- Check on a physical phone. Safari and Firefox on macOS and Safari on the iPhone Simulator have had smoke tests.
