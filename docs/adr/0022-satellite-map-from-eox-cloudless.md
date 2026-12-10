---
status: superseded by ADR-0040
---

# A satellite map from EOX's cloudless imagery

Viewers can now switch the globe from its plain navy map to a satellite map, which ADR-0004 left for later. MapLibre ships no map data of its own, so the imagery has to come from a third party, and ScoreMap is a hobby site with no budget, no sign-in and nowhere safe to keep a key. We compared four sources in November 2026:

- **EOX's Sentinel-2 cloudless** (EOxCloudless, `tiles.maps.eox.at`): a cloud-free natural-color mosaic of the Copernicus Sentinel-2 satellites at 10 m. Its yearly maps from 2018 on are under [CC BY-NC-SA 4.0](https://cloudless.eox.at/license-non-commercial): "free to use for non-commercial purposes, provided appropriate attribution is given", and EOX's [pricing page](https://cloudless.eox.at/pricing) says to "use the provided service endpoints (WMS or WMTS) directly in your application". No key or account, and no stated request limit. Its tiles go to zoom 21, and the imagery stays sharp to about 14, past the globe's closest zoom (11).
- **Esri World Imagery**: the sharpest imagery, but under the Esri Master License Agreement, and we couldn't confirm from Esri's own terms that a public site may use it with no account or key; Esri steers developers to a keyed account.
- **MapTiler's satellite map**: a free account and a key shipped to the browser, its logo on the map, non-commercial only, and a monthly request cap after which the map stops.
- **NASA GIBS Blue Marble**: public and keyless, but at about 500 m a pixel it blurs well before the globe's closest zoom.

We chose EOX's 2024 map. ScoreMap is non-commercial (no ads, no charges), which the license needs. The license also asks for attribution, and EOX asks for its credit in the map ("EOxCloudless https://cloudless.eox.at by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2024)"). The satellite map first showed it at the bottom left of the globe; in November 2026 the owner chose to show no credit at all, knowing this falls short of the license's attribution term. The browser fetches the tiles straight from EOX; the server neither proxies nor caches them.

## Consequences

- The satellite map is a viewer setting (`mapType`, saved with the rest, the plain map unless switched), picked in Map Type on the rail (Plain or Satellite), not a theme: the theme still colors the borders, place names, halo and everything over the globe on either map.
- On the satellite map the imagery takes the place of the plain map's surface; the borders, state lines and place names stay, and the coastlines go, as the imagery shows the coast. The halo and starry background stay; MapLibre's own atmosphere and any night side stay off, as on the plain map. Pins, score cards, trails and clusters look as on the plain map.
- The satellite map originally zoomed to 13 and the plain map to 11. Both later went to street level for 3D buildings.
- Both map types' layers are always in the globe's style (`globeStyle`), the other type's hidden, so switching is a restyle in place, as a theme change is, and the plain map fetches no imagery. A newer year's mosaic is a change of the year in the tile address.
- With no credit shown, ScoreMap doesn't meet the license's attribution term, so EOX could ask it to stop using the imagery or block its requests; showing the credit again (a line, or a button that opens it) would put that right. If ScoreMap ever earns money, the imagery needs EOX's commercial license or another source. If EOX's service goes away or changes its terms, only the satellite map is lost; the plain map doesn't depend on it.
