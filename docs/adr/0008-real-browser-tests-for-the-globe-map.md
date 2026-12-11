---
status: superseded in part by ADR-0042 (against our own renderer)
---

# Real-browser tests for the globe map, against an injected local style

The globe map (`web/src/globe/globeMap.ts`) is tested in headless Chromium through Vitest's browser mode and Playwright, drawing on a tiny local style passed in by the tests: a background and nothing else, so no tiles, fonts or network. The map wiring (pins, clusters, score cards, selection, animations) only means anything with MapLibre really running, which needs WebGL and a page, so mocking MapLibre or using jsdom would test our guesses about it rather than the map. The app passes its own style, `globeStyle` (once OpenFreeMap's made over, ADR-0041); taking the style as an option is what lets the tests leave the network out. The price is a slower, heavier test run and Chromium to install, so these tests are kept to the globe map in a separate Vitest project: `npm test` stays the fast Node run, `npm run test:browser` runs them, and CI runs both. With no glyphs in the test style, cluster counts aren't drawn, so the tests look for the clusters rather than their numbers; the place names and the map's real look aren't covered, and are still checked by running the app. One exception: how names are placed as the globe turns (none written past its horizon) is tested with a layer of plain squares standing in for them, which MapLibre places the same way; the names' own words, fonts and look still aren't.

Once MapLibre is replaced by our own renderer (ADR-0042), these tests run against it, in the same way.
