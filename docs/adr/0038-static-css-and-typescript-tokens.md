# Static CSS custom properties and typed TypeScript tokens

ScoreMap's earlier theming system (ADR-0011, ADR-0014) modeled the look as a checked JSON file with OKLCH color-step generation, a runtime schema validator, a Vite HTML-injection plugin, and live theme-switching plumbing (`useTheme`, `applyTheme`, `GlobeMap.setTheme`). That machinery was built for swappable JSON themes and a future viewer theme picker.

ScoreMap now has a single dark look with only occasional tweaks. Maintaining a JSON schema, OKLCH step generator, and runtime theme switching added friction to every visual edit without paying for itself: nearly every color had already become a direct literal rather than a generated step, and newer visual details lived directly in CSS.

We replace the JSON theme validator and runtime theme-switching layer with static tokens split cleanly by consumer, superseding ADR-0011 and ADR-0014:

- **CSS custom properties (`web/src/theme/tokens.css`)** hold the shared design tokens used across the page and DOM styling (palette, typography scale, spacing, border widths and radii, and cross-component tokens), along with `html { background: var(--palette-background-default); }`. Linking `tokens.css` from `web/index.html` and importing it at the top of `web/src/index.css` keeps the first paint black with no flash and gives browser tests every token automatically, without a Vite HTML-injection plugin or `applyTheme`. Single-use component values live directly in each feature's co-located stylesheet imported from `web/src/index.css`.
- **A typed TypeScript module (`web/src/theme/tokens.ts`)** holds the values MapLibre, Canvas, and layout code read at runtime: sport colors (`palette.sports`), globe and street-detail layers, place names, pin and cluster settings, trails, hover styles, and card layout measurements (`venueGap`, `nameClearance`, `minWidth`), along with `globeFonts.ts`, `statusKey`, `zoomStops`, and `sports`. TypeScript checks the structure at build time.
- **One source of truth for shared values**: tokens used by both CSS and TypeScript (such as `--globe-surface`, `--selection-color`, `--score-card-fill`, `--score-card-hot-indicator-spectrum-*`, and typography sizes used on the globe) live in `tokens.css` and are read from it by `tokens.ts`, so CSS and MapLibre cannot drift.

## Consequences

- Adding or changing a CSS-only visual token is a direct edit to `tokens.css` (and its CSS consumer), with no JSON schema, validator, or manual property-count test to update.
- Adding or changing a globe/canvas token is a direct edit to `tokens.ts`, checked by `tsc`.
- Runtime theme switching (`useTheme`, `applyTheme`, `GlobeMap.setTheme`, `PinSource.themeChanged`) and the OKLCH `paletteSteps` generator are removed. `web/src/globe/restyle.ts` stayed, as `GlobeMap.setMapType` still used it to switch between the plain and satellite maps in place, until the satellite map went (ADR-0040).
- Core globe helpers (`GlobeMap`, `globeStyle`, `placeNames`, `pinLayers`, `cardLayoutLayers`, `statusLook`, `trailLayer`, `scoreCard`, `gameColor`) still accept an optional `Theme` parameter defaulting to the built-in tokens, so unit tests can exercise behavior with custom inputs.
- Runtime hex color helpers (`mixColors`, `isHexColor`) stay in `web/src/theme/palette.ts`.
