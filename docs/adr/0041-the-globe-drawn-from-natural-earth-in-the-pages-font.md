# The globe drawn from Natural Earth, in the page's font

Once the globe stopped at zoom 6 (ADR-0040), it used OpenFreeMap's vector tiles (ADR-0004) only for the sea, coastlines, country borders and state and country names, and its fonts (ADR-0006) for the names. But each tile carries every layer OpenFreeMap has, roads, buildings, land use and points of interest among them, so a tile was 50 to 600 KB gzipped and a view loaded several, one to two megabytes for the first view and more for each pan somewhere new; and the browser had to fetch OpenFreeMap's style, then its tile list, then the tiles before the globe could draw. In December 2026 the owner chose to drop OpenFreeMap and draw the globe from files built with the app, as its state lines already were (ADR-0026).

The sea (oceans and lakes), the coastlines and the country borders are Natural Earth's 1:50m shapes (public domain), simplified to about a kilometer, under a pixel at zoom 6; the countries' and every country's states' names are Natural Earth's, each where Natural Earth places it, with the zoom it starts showing at and its rank. `npm --prefix web run natural-earth` (`web/scripts/naturalEarth.ts`) makes them, five files in `web/src/globe/naturalEarth/`, about 355 KB with Brotli in all, fetched once with the style and kept as long as the app doesn't change. The names are written in the page's own Open Sans, which MapLibre draws itself when a style names no font server, in place of OpenFreeMap's Noto Sans.

## Consequences

- The globe fetches nothing from outside the app to draw: no style, tiles, sprite or fonts. Its style is made in full by `globeStyle`, so it can't fail to load; the loading screen's "the map didn't make it" error and its retry went with it.
- Natural Earth's 1:50m coastlines and lakes are a little coarser at zoom 6 than OpenStreetMap's were in the tiles. Its 1:10m shapes are finer but several times the size.
- Country and state names follow Natural Earth's ranks and zooms, which differ from OpenFreeMap's; which show where is tuned by eye, in `naturalEarth.ts`.
- The globe's names are in the same font as the page's text, and are measured in the font they're drawn in. MapLibre draws them on the device as they're needed, rather than fetching them drawn.
- Rebuilding the files is by hand, as for the state lines; Natural Earth changes seldom.
