# PROTOTYPE: ScoreMap's own globe renderer (`?globeProto=1`)

Throwaway. It answers one question: would a globe renderer of our own, in place of MapLibre GL, be faster and smaller and still look the same? MapLibre stays the default; `?globeProto=1` swaps it for this one, and the badge at the top shows the frame rate and links back.

## How it fits in

`ProtoMap` (`map.ts`) is a seam with the same shape as the part of MapLibre's `Map` the app calls, so `globeMap.ts` builds one in place of MapLibre's `Map` (`protoMap` in `globeProto.ts`) and the app's own code runs on it unchanged: the style from `globeStyle`, the place names, the pins, clusters and trails, the card layout, the horizon and the score cards. The only other changes are `placedCard.ts` and `pinPulse.ts`, which take their `Marker` from `marker.ts` (a MapLibre marker, or a `ProtoMarker` on a `ProtoMap`).

| File | What it does |
| --- | --- |
| `projection.ts` | MapLibre's globe camera, to the hundredth of a pixel: radius, camera height (fov 36.87°), what faces the camera, project and unproject |
| `meshes.ts` | Natural Earth polygons cut into 2° cells and triangulated with earcut; lines split to 1° |
| `renderer.ts` | WebGL2: the sea, fills, lines (instanced, antialiased, dashed, one stencil per layer), circles (MapLibre's shader) and sprites |
| `labels.ts` | Names as sprites in an atlas; collision grid |
| `style.ts` | The style: sources, layers, filters, feature state, symbol placement as MapLibre does it (top layer first, sort keys, overlap, perspective scaling) |
| `expressions.ts` | The style expressions the app uses |
| `gestures.ts` | Drag, wheel, pinch, inertia, keyboard, clicks |
| `map.ts` | The seam: camera moves (`jumpTo`, `easeTo`, `flyTo`, `cameraForBounds`...), events, frame loop |
| `marker.ts` | Score cards and pulses as DOM markers, one transform write each per frame, at the end of it |

## Choices

- **Names are sprites.** Each name is written once by Canvas 2D in the page's own Open Sans, with its halo (`strokeText`), into a 2048² atlas, then drawn as a quad. It's the simplest way to get the page's font, its kerning and its halo exactly, with no glyph SDFs or shaping of our own; the atlas fills only with the names in view, and a size is snapped to half a pixel. The cost is a blurrier name while a zoom changes its size, and no rotation or curved text (the app wants neither).
- **No worker.** Venue dots, clusters, small pins, footprints and trails are drawn on the GPU each frame from the app's GeoJSON. `setData` swaps the array and asks for a frame; nothing is posted to a worker, so the card layout's `setData` traffic (MapLibre's 115–135 ms/s at 4×) is gone.
- **Score cards stay DOM**, placed as today: the app's card layout picks each card's spot, and each card is a marker whose `transform` is written once a frame, after the globe is drawn, with no layout reads in between.

## Measured

Worldwide scenario, 45 score cards, 1440×900 at 2×, built with `vite build` and the same scripts for both, on `main` after #618 (the horizon read once a frame, less blur).

The scripts are in `perf/`, with MapLibre's own runs on `main` in `perf/baseline/`. Build with `npx vite build --sourcemap` in `web/` (`profile.mjs` attributes time through the source map), serve the build with `npx vite preview --port 4799` while a run's server has the worldwide scenario going (preview proxies `/api` and `/hubs` as the dev server does), then from `web/`:

- `node src/globe/globeProto/perf/profile.mjs dist <url> <cpu slowdown>`: frame times and main-thread time per second, and script time per module, for idle, a pan and a zoom.
- `node src/globe/globeProto/perf/trace.mjs <url> <cpu slowdown>`: the browser's rendering phases on the main thread during a pan.
- `node src/globe/globeProto/perf/trace-msgs.mjs <url> <cpu slowdown>`: the same, with the messages posted to MapLibre's worker counted.

Add `?globeProto=1` to the URL for the prototype.

| | MapLibre | Prototype |
| --- | --- | --- |
| Pan, 1× | 60 fps; tasks 536 ms/s, script 326 | 60 fps; tasks 334 ms/s, script 179 |
| Zoom, 1× | 60 fps; tasks 239 ms/s, script 145 | 60 fps; tasks 123 ms/s, script 59 |
| Pan, 4× CPU | 34 fps; p95 frame 50 ms, 324 frames over 25 ms | 51 fps; p95 frame 33 ms, 104 over 25 ms |
| Zoom, 4× CPU | 52 fps; p95 33 ms, p99 67 ms | 56 fps; p95 33 ms, p99 33 ms |
| Renderer's own script, pan 4× | maplibre-gl 433 ms/s | about 100 ms/s (all of `globeProto/`) |
| rAF callbacks per frame, 4× | 15.9 ms | 8.7 ms |
| Score card restyle per frame, 4× | 2.3 ms | 2.0 ms |
| Worker messages, 4× | 161 ms/s (3,575 messages) | none |
| Land, lakes and lines built at load | (in MapLibre's worker) | 90 ms at 1×, 380 ms at 4×, main thread |

The score card restyle (`UpdateLayoutTree`) is the same on both, so it's the DOM's cost and not the renderer's. What remains of a pan at 4× is mostly the app's own script: the card layout (150 ms/s), crowd trails and the trail layer (75 ms/s).

Bundle: MapLibre is 984 KB minified (228 KB Brotli) of the main chunk's 1,670 KB, plus its 512 KB worker (122 KB Brotli). The prototype is 44 KB minified (14 KB Brotli) and earcut 7 KB. A build without MapLibre would have a main chunk of about 740 KB and no worker: about 1.45 MB less minified, 335 KB less Brotli.

## Missing

- `LngLat`, `Point` and `LngLatBounds` still come from maplibre-gl, so MapLibre is still bundled.
- Meshes are built on the main thread at load (380 ms at 4×): build them ahead of time, or in a worker.
- No context-loss handling, no response to a change of `devicePixelRatio`, no `loaded()`, no `zoom` or `data` events, `queryRenderedFeatures` only for circle layers.
- Unproject past the globe's edge, the zoomed-out latitude limit (85.05° where MapLibre goes to about 88.9°), the fly curve and inertia are close to MapLibre's but not the same.
- No halo blur; a name's sprite is scaled while its size changes.
- Not checked: a real phone, Safari, Firefox.

## To replace MapLibre fully

About three to four weeks of work:

1. Seam: own `LngLat`, `Point`, `LngLatBounds`; type the app against `ProtoMap` rather than casting it; drop maplibre-gl. 2–3 days.
2. Meshes built ahead of time (a script writing a binary of triangles and lines), so load costs nothing. 1–2 days.
3. Robustness: context loss, pixel-ratio changes, resize during moves, the missing events, unproject past the edge. 2–3 days.
4. Camera parity: the fly curve, inertia, latitude limits, keyboard, with tests in Node for the math. 2–3 days.
5. The browser tests (ADR-0008, seven files) run against `ProtoMap` instead of MapLibre: they mostly drive the map through the same API, so most should carry over, but what they assume of MapLibre's style handling and events will need work. Then the ADR rewritten. 3–5 days.
6. Safari, Firefox and phone checks (iPhone Simulator, Android Emulator), then a soak with live events. 2–3 days.
