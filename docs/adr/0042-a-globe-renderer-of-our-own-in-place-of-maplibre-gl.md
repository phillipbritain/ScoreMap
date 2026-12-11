# A globe renderer of our own, in place of MapLibre GL

Since ADR-0040 and ADR-0041 the globe draws only a plain sea, Natural Earth's land, lakes and lines, the names in the page's font, and the app's own pins, clusters and trails, with no tiles, no tilt and nothing closer than zoom 6. MapLibre GL (ADR-0004) still brought everything else it does: tiles, glyphs, a worker, terrain and much more, at 984 KB of the main chunk minified plus a 512 KB worker, and its work on the main thread was most of what made a pan stutter on a slow device. In December 2026 a prototype (branch `globe-prototype`, `web/src/globe/globeProto/`, behind `?globeProto=1`) drew the same globe with a WebGL2 renderer of our own, behind a seam with the shape of the part of MapLibre's `Map` the app calls, so the app's style, place names, pins, card layout and score cards ran on it unchanged. The owner compared the two and found it "a pretty exact match", so chose to replace MapLibre with it, for speed, size and control: what the globe draws, and when, is then ours to change.

Measured on the worldwide scenario with 45 score cards, 1440×900 at 2×, from `vite build`, on `main` after #618:

| | MapLibre | Our renderer |
| --- | --- | --- |
| Pan, 4× CPU slowdown | 34 fps; p95 frame 50 ms | 51 fps; p95 frame 33 ms |
| Zoom, 4× CPU slowdown | 52 fps; p99 frame 67 ms | 56 fps; p99 frame 33 ms |
| Pan, 1× | 536 ms/s of tasks | 334 ms/s |
| The renderer's own script, pan at 4× | 433 ms/s | about 100 ms/s |
| Worker messages, pan at 4× | 161 ms/s | none |
| Minified (Brotli) | 984 KB (228 KB) and a 512 KB worker (122 KB) | 44 KB (14 KB) and earcut's 7 KB |

A build without MapLibre is about 1.45 MB smaller minified, 335 KB with Brotli. The full measurements, and what the prototype still lacks, are in its README on that branch.

## Choices

- **Only what ScoreMap uses.** The renderer draws what the app draws and moves the camera as the app moves it; it isn't a port of MapLibre. What MapLibre does that the app never asked for (tiles, terrain, tilt, rotated or curved text, glyph servers, its worker) has no place in it, and where it differs from MapLibre in something the app doesn't depend on, it needn't match.
- **Names are sprites.** Each name is written once by Canvas 2D, in the page's own Open Sans with its halo, into an atlas, and drawn as a quad. That gives the page's font, kerning and halo exactly, with no glyph SDFs or text shaping of our own; the price is that names can't rotate or curve, which ScoreMap never wants, and a name scaled while a zoom changes its size, to be kept sharp.
- **No worker.** The app's GeoJSON is drawn straight from the main thread: `setData` swaps the data and asks for a frame. The card layout's `setData` traffic to MapLibre's worker (115–135 ms/s at 4×) goes with it.
- **Score cards stay page elements**, as ADR-0010 has them: the card layout picks each card's spot, and each card's `transform` is written once a frame, after the globe is drawn. Drawing them on the GPU was weighed and dropped for now, since #618 cut their restyle to about 2 ms a frame, the same on either renderer.
- **The land and lines are built ahead of time**, not on the device at load (380 ms at 4× in the prototype).
- **WebGL2**, as MapLibre 6 already needs.

## How it lands

The renderer comes onto `main` behind a query flag, with MapLibre still the default, so every push keeps deploying a globe that works. The default switches, and `maplibre-gl` goes, only once the renderer handles a lost GPU context and pixel-ratio changes, its camera moves as MapLibre's did, the browser tests run on it, and it has been checked on Safari, Firefox and phones and soaked with live events. Until then the app keeps talking to it in MapLibre's style language (sources, layers, filters, expressions, feature state, custom layers), with types of our own for just the part it draws.

After the switch, the style language itself is replaced by an API of our own, so the app's layers say only what this renderer draws, in its own terms, rather than a subset of MapLibre's.

## Consequences

- ADR-0004 is superseded: the globe is no longer MapLibre's. Its reasons for a map over a textured sphere (readable crowds, clear borders and names) still hold, and our renderer keeps them.
- ADR-0008's browser tests run against our renderer, through the same injected local style, rather than against MapLibre. With names written by Canvas 2D in the page's font, the tests could now draw them too, where MapLibre's glyphs left them out.
- ADR-0041's names stay in the page's Open Sans, but are now written by Canvas 2D rather than drawn by MapLibre. Its Antarctic coast, kept north of 85°S for MapLibre's globe, is ours to keep or drop.
- ADR-0010's trails stay a custom WebGL layer, now of our renderer.
- What MapLibre did that nobody wrote down, such as how its camera eases or how it places a name it has no room for, is ours to keep matching. Anything the globe should do differently is a change of our own code, not a fight with a library's.
- Upgrades of MapLibre, and its fixes for new browsers and GPUs, no longer reach ScoreMap: a browser's or a GPU driver's quirk is ours to find and work around.
