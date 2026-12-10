# A plain globe, zoomed no closer than a region

The globe zoomed in to street level (zoom 17), where it tilted and showed 3D buildings, roads and building footprints, and a score card's menu could fly to its venue there. Viewers could also switch to a satellite map (ADR-0022). Every zoom level in has four times the tiles of the last, so panning close in fetched many tiles, from OpenFreeMap and, on the satellite map, from EOX, for detail ScoreMap doesn't need: it shows where events are, which a region's view does. In December 2026 the owner chose to stop the globe at a region (zoom 6) and to drop what only showed closer in, the satellite map with it.

## Consequences

- The globe zooms from the whole globe in to zoom 6, one limit for every view (`web/src/globe/zoomSettings.json`), and never tilts. 3D buildings, building footprints, local water, roads, built-up areas and the score card menu's Zoom to venue are gone.
- There's one map, the plain one: no Map type in Settings, no `mapType` setting (one saved by an older version is ignored), no imagery from EOX, and so no shortfall on its license's attribution term (ADR-0022). Switching map type was the last use of restyling the map in place, which went with it.
- The base style's sprite is left out of the globe's style: every icon the globe draws is its own, so the browser no longer fetches it.
- Events at venues close together, such as one city's stadiums, may stay in one cluster fully zoomed in.
- The globe still draws from OpenFreeMap's vector tiles (ADR-0004), though at zoom 6 and below it uses them only for the sea, coastlines, country borders and state and country names. Drawing those from files built with the app, as the state lines are (ADR-0026), would end the need for tiles but not for OpenFreeMap's fonts (ADR-0006), and was left for later. ADR-0041 then did it, fonts and all.
