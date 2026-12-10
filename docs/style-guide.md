# Style guide

How ScoreMap's look is built and where each visual setting lives: plain CSS custom properties in [`web/src/theme/tokens.css`](../web/src/theme/tokens.css) for the page and DOM surfaces, and a typed TypeScript config in [`web/src/theme/tokens.ts`](../web/src/theme/tokens.ts) for MapLibre, Canvas and layout values. When they and this guide disagree, the code is right and this guide is stale.

The decisions behind it: [ADR-0038](adr/0038-static-css-and-typescript-tokens.md) (static CSS custom properties and typed TypeScript tokens, superseding ADR-0011 and ADR-0014), [ADR-0012](adr/0012-color-for-league-status-by-glow.md) (color stands for sport; status shows by brightness and glow), [ADR-0037](adr/0037-scoremap-picks-a-color-per-sport.md) (ScoreMap picks a color for each sport), [ADR-0006](adr/0006-map-fonts-from-openmaptiles.md) (the globe's fonts come from OpenFreeMap), [ADR-0018](adr/0018-surfaces-are-glass.md) (the original glass treatment, which score cards keep) and [ADR-0023](adr/0023-solid-backgrounds-for-panels.md) (solid backgrounds for everything else, but the rail's glass button groups and glass menus). The words **theme**, **palette**, **event color** and **type style** are the glossary's ([`GLOSSARY.md`](../GLOSSARY.md)).

## Contents

The guide is long: read this list, then only the sections the task needs (`grep -n '^## ' docs/style-guide.md` gives each one's line).

- [How the theme is organized](#how-the-theme-is-organized): `tokens.css` and `tokens.ts`, how shared values stay in one place, and motion: score changes, cards coming and going, an event's celebration, the first load's reveal, switching map type, reduce motion.
- [The palette](#the-palette): what each main color is for (`primary`, `secondary`, status colors, sport colors, background, text), with the dark look's values.
- [Component colors](#component-colors): colors for the globe, events on the globe, panels and controls, the page and the events list.
- [How an event's status shows](#how-an-events-status-shows): Live, upcoming and final by brightness and glow; the hot event indicator, glass, tooltips, hover and focus.
- [Typography](#typography): the font family and each type style, and which text uses it.
- [Spacing and shape](#spacing-and-shape): the spacing unit, corner radius and border widths; corners, logos and marks.
- [Other sizes](#other-sizes): free sizes on the globe (pins, clusters, trails, halo) and on the page.
- [Text on the globe](#text-on-the-globe): globe fonts from the map's font server, and which it has.
- [Changing the look](#changing-the-look): editing tokens, trying changes on a local run, and what stays in code.

## How the theme is organized

ScoreMap has one dark look — a Midnight navy globe in near-black space with neutral obsidian surfaces and purple-blue accents — defined as static tokens (ADR-0038):

- **Page and DOM styling (`web/src/theme/tokens.css` and co-located feature stylesheets)**: plain `:root` CSS custom properties for shared design tokens (`--palette-*`, `--typography-*`, `--spacing`, `--shape-*`, and cross-component tokens) plus `html { background: var(--palette-background-default); }`. Linked in `web/index.html` and imported at the top of `web/src/index.css` alongside co-located feature stylesheets (`base.css`, `panel/eventPanel.css`, `globe/scoreCard.css`, `rail/rail.css`, and so on), so the first paint is black with no flash and browser tests receive every token automatically. Single-use component values live directly in their feature stylesheet.
- **Globe, Canvas and layout (`web/src/theme/tokens.ts`)**: a typed `theme` constant checked by `tsc` at build time, holding what MapLibre, Canvas and layout code read in JS: sport colors (`theme.palette.sports`), globe and street-detail layers (`theme.globe`), place names (`theme.placeNames`), small pins (`theme.pin`), clusters (`theme.cluster`), trails (`theme.trail`), selection (`theme.selection`), hover (`theme.hover`) and score card layout measurements (`theme.scoreCard`).
- **One source of truth for shared values**: values read by both CSS and TypeScript (such as `--globe-surface`, `--globe-sea`, `--selection-color`, `--score-card-fill`, `--score-card-hot-indicator-spectrum-*`, and the typography font sizes used on the globe) live in `tokens.css` and are read from it by `tokens.ts`, so CSS and MapLibre stay in sync.

### Motion and behavior

Motion isn't part of the tokens: durations, easings and the animations' shapes stay in the CSS.

When an event's score changes, the card's edge glows in the event's color and fades over 1.6 seconds, and the score takes that color as it fades. When a two-sided event's score changes, the points it added show as +N (+1, +3, +6 and so on) beside the side that scored, and nothing else of that side lights up. On its score card, the score as it was turns over to +N like a flip clock's leaf, in the theme's purple for text on dark (`palette.secondary.main`), which holds and turns over to the new score, over 2.4 seconds, starting the moment the score changes; only one of the three shows at a time. In the event panel (above the score) and on its list card (just before the score), +N is a pill in the purple-blue gradient of an on control, white type, popping in and fading out over 3 seconds. A card redrawn, a panel opened, or a list card drawn partway through carries on from there rather than starting over. A field or a fight card has no scorer, so shows no +N.

A score card comes in when its event arrives on the board, or is shown again from Settings on the rail: it drops in from a little above as it fades in, landing on its trail, its trail and venue dot fading in with it. It lifts up and away as it fades out when its event drops off after finishing or is hidden, its trail and venue dot fading with it, out of the card layout at once so it holds no room as the others move in. Each takes 300 ms (`cardComingDuration`, in `web/src/globe/cardComings.ts`, as the trails need it too). A card that comes or goes as the camera moves (its venue crossing the horizon or the edge of the screen, as a venue out of view has no card but the selected event's) fades in or out in place over the same 300 ms, its trail with it; one moving into or out of a card cluster fades out or in over 200 ms (the CSS's `[data-in-card-cluster]`). A card the card layout moves further than a few pixels (`cardMoveStep`) glides there over 300 ms, easing out, its trail's start with it (`web/src/globe/cardMoves.ts`); the small steps of a card pushed along as the globe turns follow at once. While the camera moves, cards can move to keep clear of each other, come back over their venues, or come within 80 px of them where there's room (`venueReach` in `web/src/globe/cardLayout.ts`). Pinning, revealing, and changing the card count can also rearrange the view while the camera is still. A pinned card holds its position relative to its venue. Its clock line shows a small tilted pushpin at the right. A card keeps the size it was first drawn at, with room for a three-digit score, so no score, clock or selection resizes it: a clock line or a name that grows after is cut short with an ellipsis. Neither fades nor glides play until ScoreMap is ready: behind the loading screen, cards are just there.

The loading screen's rocket, and the cut-off note's, flies up and to the right, bobbing as it goes, its flame of two layers (`--palette-warning-main` around `#fde047`, in `web/src/loading/loadingScreen.css`) flickering out of step, and stars streaming past it, nearer ones bigger and quicker, fading out toward the edge of a circle around it. The user picked this, today's rocket with a new flame and stars in place of its speed lines, from two rounds prototyped on November 19, 2026, preserved on the throwaway branch `phillipbritain/rocket-loader-prototype`.

The message under the loading screen's rocket, and the cut-off note's, drifts in a word at a time: each word rises into place out of a blur over 0.3 seconds, 35 ms after the one before, glowing in `--palette-accent`. This is variant E2 of the comparison preserved on the throwaway branch `prototype/loading-text`, chosen by the user on November 14, 2026.

ScoreMap comes in as one on its first load. From its first paint the page is the theme's background (`web/src/theme/tokens.css` is linked in `index.html`, so it never flashes white), and the loading screen is solid, hiding the globe as it draws, its rocket alone in the middle: the rail, the top rail and any message wait out of sight. When ScoreMap is ready, the loading screen fades away over 0.4 s, and as it does the rail, the top rail, the events list's contents, the welcome tour on a first visit and any message fade in over the same 0.4 s, so the globe, its score cards and place names, and the controls arrive together (`web/src/loading/revealPhase.ts`). This was the user's pick of three prototyped on November 18, 2026, preserved on the throwaway branch `phillipbritain/load-reveal-prototype`.

Switching map type cross-fades. The old map stays on screen while the new one's tiles load out of sight; then the satellite imagery, which lies over the plain map's land and sea, fades in over it, or out from over it, in one go over 0.4 s, and the old map's layers go once they're covered (`web/src/globe/mapTypeFade.ts`). Tiles still missing after 4 seconds don't hold the switch up: it fades then, and they arrive as they load.

On the plain map, built-up areas and major roads fade in from zoom 7. Secondary roads start fading in at zoom 9, tertiary and local roads at zoom 12, and service roads and building footprints at zoom 13. From zoom 15 to 16, both map types tilt and buildings rise to their mapped heights. The plain map adds local water and fades the footprints out as the buildings rise. The satellite map shows the 3D buildings over its imagery. These details come from the same vector tiles as the borders. Zooming out reverses the transition.

A score card's menu opens with a right-click, long press, or the keyboard's context-menu shortcut. It sits above the card, or below it where there's no room, with a pointer on its edge at the card's center, and follows the card as the globe moves. Alongside Pin Card or Unpin Card, Zoom to venue flies straight to the venue at street level.

Ctrl+A (⌘A on a Mac) selects nothing on the page, only a text field's text in one (`web/src/keyboard/selectAll.ts`); text is still selected by dragging over it. Nothing on the globe can be selected or dragged as page content, so a press there always moves the globe.

Double-click or double-tap the map to zoom in one step. Double-right-click the map to zoom out one step. In each case the clicks or taps must be within 12 screen pixels of each other.

Home on the rail returns the globe to the first-visit view for the viewer's region. It's available on both desktop and touchscreens.

A rail popover that's a panel (Settings, Feedback) opening slides out a little from the rail as it fades in over 160 ms; closed, it slides back as it fades out over 120 ms, out of reach as it goes. Feed, the phone Menu and the top rail's Scenario are glass menus instead (see [Glass](#glass)), each lying over its button, its corner on the button's, as wide as its contents, and growing out of the button as iOS's menus do (`web/src/rail/glassMenu.ts`). Opening, its glass grows out of the button's shape on a spring, a little past its size, as a circle at first and then spreading into the menu's shape, while its contents fade in once the glass has nearly reached them and the button fades out under it. Closing, its contents fade first, then its glass shrinks back into the button, a circle for its last stretch, and the button fades back in as the glass fades out over it; closed from a phone's panel drilled into, the glass first takes the panel's box, so it's the panel that shrinks into the button. This is variant B of the comparison preserved on the throwaway branch `phillipbritain/glass-menu-prototype`, chosen by the user on December 2, 2026. On a phone (640 px wide or narrower, or landscape 500 px tall or shorter), the rail is a single round glass Menu button at the top right of the globe with Feather's "menu" icon: it turns the accent color (`components.Rail.open`) while open and carries no badge; its only dot, in the on gradient, says the globe shows Past events (the Leagues filter dot sits on its list entry instead). Its list's entry for Past events names what shows by Feed's icon: "Live", or the day, a pill lit in the on gradient. Opening it shows the Menu list as a glass menu over the button, beside the top rail's Scenario button, which is round too. Picking Settings, what shows (Feed) or Send feedback opens that panel in the Menu's place, sliding it in from the right over 200 ms as the Menu list and its glass fade out under it: solid, its corner on the sheet's and as large as its contents need up to the screen's size (lying over the top rail where they meet, which fades out while the panel reaches its corner, so none of it shows past the panel's rounded corner), with its name and a close button (×) at its top right in place of Back, which closes it and the Menu with it; with reduce motion the panel is there at once. The event panel opening slides up into place from below the globe's foot, in either view, over 220 ms, and closed, slides back down off it over 160 ms. It doesn't fade, as the score block's glass would flash as its blur stopped seeing the globe. Picking another event while it's open changes it in place. With reduce motion a popover (a glass menu too) fades in place as it opens, the panel is there at once, and either goes at once.

On a phone, where the event panel is a bottom sheet, it can be swiped down to close as well as by its close button: a drag down from anywhere on it but its band (which scrolls) moves the panel with the finger, giving only a little upward. Let go past 30% of its height, or flicked down, it slides off the screen over 180 ms and closes; otherwise it springs back over 260 ms, overshooting slightly. A grabber, a short pill at the middle of its top, says so. This is variant B of the comparison preserved on the throwaway branch `phillipbritain/swipe-close-proto`, chosen by the user on November 14, 2026.

An event finishing celebrates (`GLOSSARY.md`, "Celebration"; `web/src/celebration/celebration.ts`). Its score card, where it has one on screen, gets confetti in its teams' colors (the two strongest colors of each logo, else the color the event played in) and white: a small shower of 34 pieces that pop out along the card's very top edge and drift down through it, more falling in from its top over the first half of its 2.8 seconds, kept to the card (3 px past its edges at most) and moving with it, under the event panel and the rail. In an open event panel, a fireworks show plays inside the panel: six rockets go up from along its foot over 1.8 seconds, each bursting between a fifth and half of the way down it into a ring of sparks in one of those colors, lifted toward white so they glow, fading and twinkling out over 1.7 seconds. 4.2 seconds after the finish the panel closes itself, sliding down off the screen as a close does but slower, over 550 ms, easing in, and the event's score card goes out at the same moment, the card dimmed as Final throughout.

With the device's reduce motion setting on, changes still show but nothing moves or blinks. An event finishing plays no confetti or fireworks, and its panel closing itself goes at once. A score's glow fades in place without shrinking. A score card coming in or going out fades in place, without dropping in or lifting away, and one the card layout moves goes straight there without gliding. A score card's score swaps to +N and back in place without turning, and a +N pill is there at once without popping, then fades. A hot event's holo glass and holo halo stay, standing still. Every pulse over a small pin or a cluster is a still ring that fades in and out in place without growing. The loading screen's rocket fades in and out in place instead of flying, its flame steady and the stars standing still, its message is there at once, and it goes at once when ScoreMap is ready instead of fading, everything it hid there at once with it. Drilling into a phone Menu panel or going Back swaps panels at once without sliding. An event panel let go after a swipe closes or springs back at once. Camera moves jump instead of easing: MapLibre does this for any camera move not marked `essential`, so none is.

## The palette

The **palette** defines the main colors by role in `tokens.css` (`--palette-*`), with sport colors in `tokens.ts` (`theme.palette.sports`):

| Token | What it's for | Value |
| --- | --- | --- |
| `--palette-primary-main`, `-light`, `-dark` | Neutral obsidian/charcoal chrome, outlines, and 3D buildings | `#333842`, `#68707d`, `#111317` |
| `--palette-secondary-main`, `-light`, `-contrast-text` | The violet-lavender UI accent: open rail buttons, and the event panel's consistent non-sport accent | `#a78bfa`, `#c4b5fd`, `#0c081a` |
| `--palette-accent` | Neutral brushed-silver fallback: mixed-sport clusters, unknown sports, welcome tour arrow/spotlight ring, and the loading message glow | `#cbd5e1` |
| `theme.palette.sports.<sport>` | An event's color, by its sport, whatever its status (ADR-0037): small pin ring and glow, score card outline and glow, trail, single-sport cluster, pulse, list card border and live glow. Event panels use `--palette-secondary-main` (with `--palette-secondary-contrast-text` on it). One for each of ScoreMap's eleven sports; an unknown sport takes `--palette-accent` | Football `#ff6b2b`, Basketball `#ffaa1d`, Baseball `#ff3358`, Hockey `#29d3ff`, Soccer `#22f58a`, Cricket `#b8ff2e`, Rugby `#14d9c4`, Tennis `#ff47b6`, Racing `#e2e8f0`, Golf `#3b82f6`, MMA `#e879f9` |
| `--palette-error-main`, `-light` | Errors and live clock dot: live clock dot in `main`, Feedback panel error and over-limit counter in `light` | `#ef4444`, `#fca5a5` |
| `--palette-warning-main` | Loading rocket's outer flame | `#f97316` |
| `--palette-background-default` | Page background on first paint and loading screen (see `--page-background-bottom` for the app gradient) | `#000000` |
| `--palette-background-paper` | Solid panel, popover, and control surfaces, and the mix target when dimming pins/trails | `#0f1115` |
| `--palette-text-primary` | Main text across panels, rail, score cards, and controls | `#f8fafc` |
| `--palette-text-secondary` | Secondary text: panel labels, venue subtitles, inactive chips, ranked team numbers | `#949ca8` |
| `--palette-text-link` | Links (feedback form thanks, a video's Watch on ESPN) | `#c4b5fd` |
| `--palette-divider` | Lines between menu parts and panel bands | `#22262e` |
| `--palette-action-hover` | Control hover background | `#22262e` |

## Component colors

Each part's colors live in `tokens.css` (referencing palette tokens via `var(--palette-...)` where they match) or in `tokens.ts` for MapLibre-only layers:

### The globe

The globe also renders a soft blue orbital inner atmospheric limb overlay (`.globe-atmosphere`, synced with the outer `.globe-glow` halo) directly over the WebGL canvas and beneath score cards.

The globe's colors, its atmosphere and the sky around it are Midnight, chosen by the user on December 3, 2026 from a prototype of alternatives: a step brighter and bluer than the deep navy before it.

| Setting | What it colors | Dark theme |
| --- | --- | --- |
| `components.Globe.surface` | The globe's land, dark slate so pins and score cards pop against it | `#263449` |
| `components.Globe.sea` | Midnight navy oceans and lakes, plus local water at street zoom | `#0a1c37` |
| `components.Globe.streetDetail` | Built-up areas, building footprints, main roads and local streets on the plain map | `#33445c`, `#7489a3`, `#9bb0c8`, and `#566b85` |
| `components.Globe.coastlines.color` | The edges of the sea (lakes and rivers aren't outlined) | `rgba(135, 180, 235, 0.42)` |
| `components.Globe.countryBorders.color` | Country borders | `#8099b6` |
| `components.Globe.stateLines.color` | State and province lines, the United States' and Canada's only (ADR-0026) | `#4a5f7a` |
| `components.Globe.disputedBorders.color` | Disputed borders, dashed | `#6a83a0` |
| `components.Globe.halo.inner.color` | The halo close around the globe's edge | `rgba(115, 175, 245, 0.5)` |
| `components.Globe.halo.outer.color` | The halo's wider, fainter outer glow | `rgba(40, 92, 175, 0.42)` |
| `components.PlaceNames.<kind>.color` | A kind of place's name: `city` (national capitals included), `state`, `country` | `#dbe5f2` for every kind: state names stay quieter than city names by their smaller size and capitals, not a dimmer color, which got lost on the land |
| `components.PlaceNames.<kind>.outline.color` | The outline around its letters | `#06101f` for every kind |
| `components.Sky.color` | The sky around the globe | `#03050b` |
| `components.Sky.glow` | A subtle glow in the middle of the sky, behind the globe | `#0c1d3a` |
| `components.Sky.stars.white`, `.cool`, `.warm` | The scattering of stars in the sky | `#ffffff`, `#e4effa`, `#f5f7fa` |

### Events on the globe

| Setting | What it colors | Dark theme |
| --- | --- | --- |
| `palette.sports.<sport>` | An event's color, by its sport (see [The palette](#the-palette)) | Each sport's own |
| `theme.pin.<status>.core.color` | A small pin's core: a fixed hex color, or `null` to draw in the event's color dimmed by its status | `#ffffff` for Live (crisp white star cores ringed in sport color); `null` for Upcoming and Final (solid dots in their dimmed sport color) |
| `theme.cluster` fill | A card cluster's disc uses the same event color as its ring (brushed silver `#cbd5e1` from `--palette-accent` for mixed-sport clusters) | Event color / `#cbd5e1` |
| `components.Cluster.count.color` | The number on a card cluster. A theme that leaves it out uses the ring's color | `#030812` |
| `components.Selection.color` | The selected event's pin ring and score card outline | `#ffffff` |
| `components.ScoreCard.fill` | A score card's fill, tinting its glass (see [Glass](#glass)) | `#0d0f13` |
| `components.ScoreCard.text` | A score card's text | `text.primary` |
| `components.ScoreCard.shadow` | The drop shadow a starting event's score card settles with | `background.default` |

### Panels and controls

Beside the palette's background, text, divider and hover:

| Setting | What it colors | Dark theme |
| --- | --- | --- |
| `components.Controls.surface` | The "No events right now." message | `background.paper` |
| `components.Controls.on.fill`, `.text` | A speed key that's on, and the Feedback panel's Submit | `#f8fafc`, `#040507` |
| `components.EventPanel.surface.top`, `.bottom` | The event panel (on a desktop, its venue part and band), shading from top to bottom | `background.paper`, `background.paper` (solid) |
| `components.EventPanel.scoreBlock.top`, `.bottom` | The event panel's score block, shading from top to bottom: on a desktop the tint of its glass (see [Glass](#glass)) | `#090b0e`, `#090b0e` |
| `components.EventPanel.score.fill`, `.text` | A team's score box on the event panel; on a desktop the box is a pane of the score block's glass instead, only its text this color | `#1c2028`, `text.primary` |
| `components.EventPanel.unofficial` | The note on unofficial stream links | `text.secondary` |
| `components.EventPanel.photo.glow` | The glow behind the venue and its links when the venue has no photo | `#252a34` |
| `components.EventPanel.shadow.color` | The event panel's drop shadow | `transparent` |
| `components.Rail.surface` | The rail's panels (Settings and the Feedback panel), on a desktop and drilled into from a phone's Menu. The rail's groups of buttons (including the phone Menu button) are score cards' glass instead, and Feed, the phone Menu list and the top rail's Scenario are glass menus (see [Glass](#glass)) | `background.paper` |
| `components.Rail.outline` | The thin outline round the rail's panels on a desktop, lighter than the globe's land and sea so a panel stands off the globe under it, on the plain map and the satellite map alike | `primary.light` |
| `components.Tooltip.surface`, `.outline` | A tooltip (see [Tooltips](#tooltips)), a step lighter than the panels it may sit over, and its thin outline, which sets it off from them | `#171a20`, `#3b414d` |
| `components.Rail.shadow.color` | Their drop shadow | `transparent` |
| `components.Rail.open` | A rail button's icon while its popover is open (including the phone Menu button); the dot on the Settings button or phone Menu entry while events are filtered or Orbit is on; and the ring round the map showing in Settings' Map type | `secondary.main` (violet) |
| `components.Rail.count` | The count of leagues that are on, after a sport's name and on the "All leagues" chip (in `Rail.on.text` while a sport's are all on) | `text.secondary` |
| `components.Rail.hint` | The hint beside "All leagues" | `text.secondary` |
| `components.Rail.chip.outline` | A league chip's outline | `primary.main` |
| `components.Rail.chip.badge` | The badge counting leagues, after a sport's name and on the "All leagues" chip | `primary.dark` |
| `components.Rail.on.fill`, `.outline`, `.text` | A chip that's on: its fill, with `Rail.on.tint` of its outline's color mixed in (0.14), its outline and glow (`Rail.on.glow.radius` and `.opacity`, 8 and 0.35), and its text, as the welcome tour's chips and its Next and Done buttons have them. In Settings the outline is the on gradient instead (see `components.EventsList.on.start`), around a tint of its end color, and the text `text.primary`, as for the card count picked; a league or conference chip that's on is lit in its sport's color (see `gameColor`) in place of `secondary.main`, its text that color mixed 55% with white | `primary.dark`, `secondary.main`, `secondary.light` |
| `components.LoadingScreen.dim.color` | The loading screen, solid, hiding the globe while ScoreMap loads; and the cut-off note's dim over the globe, as opaque as `components.LoadingScreen.dim.opacity` (see [On the page](#on-the-page)) so the globe shows through | `background.default`, as the sky |
| `components.LoadingScreen.rocket.color` | The loading screen's flying rocket: its body and fins, and the stars streaming past it (its window is the dim's color) | `text.primary` |
| `components.LoadingScreen.rocket.flame.outer`, `.inner` | The flame under the rocket: its outer layer, and the inner one inside it | `warning.main` (orange), `#fde047` (yellow) |
| `components.LoadingScreen.message` | The message under the loading screen's rocket | `text.primary` |
| `components.LoadingScreen.glow.color` | The glow around the loading screen's message | `secondary.main` |

A league that's on is lit in the violet accent (`secondary.main`), rather than filled in off-white: a white chip stood out against the dark theme. A lit speed key and the selection stay bright off-white; a rail button whose popover is open is violet.

Feed's icon says what shows. Live, it's Lucide's "radio", waves either side of a dot that's Live's blinking red dot (`components.EventsList.live`, glowing, still with reduce motion); while a day of Past events shows, it's Lucide's "history", a clock turning back, on the button lit in the on gradient. The phone Menu's entry for what shows has the same icon, so its "Live" has no dot of its own.

The rail's Top Events / My Leagues button is one square cut corner to corner by a faint slash, each half its own button with its icon in its corner: Top Events' flame at the top left, My Leagues' bookmark at the bottom right. The half showing is lit: the flame stroked in fire's colors, yellow at its base through orange to red at its tip (`--top-events-split-fire-*` in `web/src/rail/rail.css`), glowing orange; the bookmark in the on gradient (see `components.EventsList.on.start`), glowing violet. The other is dimmed, lighting white with a glow under the pointer or keyboard focus, and nothing changes size. A pick lights at once, before the globe changes. This is variant E of the comparison preserved on the throwaway branch `prototype-top-events-split`, chosen by the user on December 9, 2026.

In the phone Menu the same choice is two rows like the Menu's others under a small uppercase Show heading, each with its icon and name. The row showing is tinted, its icon lit as on the rail, with a violet check (`secondary.main`) at its end; the other is dimmed. A pick shows at once, before the globe changes, with no gray flash from Safari on the tap. This is variant C of the comparison preserved on the throwaway branch `prototype-top-events-choice`, chosen by the user on December 9, 2026.

### The page and the events list

The page behind the globe and the list, the events list and its list cards, and the globe's Globe view / List view button. The theme gives their colors directly, as no step of its colors falls where they should.

| Setting | What it colors | Dark theme |
| --- | --- | --- |
| `components.Page.background.top`, `.bottom` | The page behind the globe and the events list, shading from its top left to its bottom right | `#08090c`, `#020305` |
| `components.Page.glow.start`, `.end` | A subtle glow from the page's top left corner, and another from its bottom right | `#08101c`, `#0c0e12` |
| `components.EventsList.surface` | The events list (shading into the page's bottom color) and its sticky section titles | `#090a0d` |
| `components.EventsList.line` | The thin lines: between the list and the globe, under its head, round its head's buttons and cards and across a card's foot | `#ffffff1f` (white at 12%) |
| `components.EventsList.muted` | Quieter text: a list card's league, status and foot, section titles' chevrons, counts, menu headings | `#949ca8` |
| `components.EventsList.live` | Live's blinking dot and its glow, in Feed's live icon and on the Feed's Live now | `#ff334b` |
| `components.EventsList.link` | A list card's Details link to ESPN | `#c4b5fd` |
| `components.EventsList.on.start`, `.end`, `.glow` | A control that's on, lit in a purple-blue gradient from start to end with a glow: a day of Past events showing and what says so (the rail's Feed button, the phone Menu's day and its Menu button's dot, the message of a day with no Final events, at the middle of the globe, the day showing in Another day…'s calendar, the events list's search box's edge while typing in it, and in Settings what's on: a chip's or option's outline around a faint tint, a switch's track, a radio's dot and the picked map's ring, all but the leagues' own chips, which take their sport's color), a pinned event's pin button, My Leagues' bookmark on the rail's Top Events / My Leagues button and in the phone Menu while it shows, and the event panel's active tab thumb | `#2563eb`, `#9333ea`, `#8b5cf6` |
| `components.EventsList.card.top`, `.bottom` | A list card's uniform dark frosted glass: a light tint shading from top to bottom over the list, blurred behind; sport color sits on the border and live glow only | `#ffffff0f`, `#ffffff04` |
| `components.EventsList.card.liveGlow.radius`, `.opacity` | How far and how strongly a Live list card glows in its sport's color, its border tinted with it | 14, 0.28 |
| `components.EventsList.size.width` | The list's width beside the globe on a wide screen, in pixels | 400 |
| `components.EventsList.size.card`, `.logo` | A list card's narrowest (a wider list fits more cards across) and a team's logo on it, in pixels | 320, 28 |

How the list is laid out stays in code: side by side with the globe on a screen wider than 640 px, the list a column at the right; stacked on a phone, the globe on top with a little less than half the height; in globe view, the globe alone. A first visit opens in globe view; later ones in the view last used. The list's head is a search box, always across it; its × shows only while there's a search, and Escape clears it. The rail's Feed menu ends with Another day…, which shows a calendar of our own in their place (on a phone, over the Feed panel's head too), the same on every browser: Back to the days, the month's name with arrows to the months either side, and its days in rows of seven from Sunday as round buttons, today ringed, the day showing lit in the on gradient, and days after today faded and out of reach. A tap on a day picks it and closes the menu at once. The list's sections (Pinned, Live, Upcoming, and Final, headed Recently finished on the running game board) keep their titles at the top as their cards scroll under them, the same padding above a title and below it, stopping short of the list's right edge so an overlay scrollbar shows beside them; a title is a button with a chevron, turned down while its section is open, collapsing it. A section's cards aren't grouped by league, as each card names its league. A list card shows its league, its clock (or its start time, with its weekday when it isn't today, or its final line), each side's logo, name and score (no score before it starts), the losing side at 45% once Final, a Live event's situation in one line on a faint tint, and a foot with its venue's city, its TV networks, a Details link and its pin button; a Final card is at 80%. The selected event's card is outlined in `components.Selection.color`.

The event panel opens across the globe's foot in split view as in globe view, the list staying beside it. It's laid out by the size of the globe's area rather than the screen's.

An event of two sides has its teams face to face at the panel's top, over the venue's photo (or the faint glow in its place), centered: the league and the event's note over it all, then each side's logo, name (its nickname where it has one) and record either side, their scores big beside them, and the clock between the scores, a Live event's Situation on a dark pill under the clock (football's down and distance, then the spot, muted; baseball's bases as a diamond, the count, and the outs as dots), and the venue's name and place under the teams. This is variant H of the comparison preserved on the throwaway branch `prototype/top-redesigns`, chosen by the user on December 8, 2026. A field's or a fight card's panel keeps its score block beside the clock and venue.

Its tabs for football, basketball, hockey, baseball, soccer and rugby (`GLOSSARY.md`, "Event details") follow ESPN's game page in the theme's own colors: sections under bold titles with a rule between them, and Gamecast's parts (board, boxes, cards and sections) one even gap apart; one team's tables at a time, picked in the team selector, and play filters in the same pill; the score board in a thin-edged box, the period being played lit in the accent; Game Leaders as a card for each side, baseball's last play in football's last-play box (a thin edge, the label over the play) between the board and the batter's and pitcher's cards, and baseball's batter and pitcher and hockey's goalies as a card each, the player's figures in a row, label over value, as a stadium's board has them; hockey's Scoring Summary as a goal a row, its time, the scorer's headshot, the scorer over who assisted, and the score after it at the right; a player's headshot (Game Leaders', the batter's and pitcher's) with their team's logo off its lower right corner, clear of the face, on a disc of the panel's color, their team's logo alone where there's no headshot; Team Stats as each side's value either side of the stat, neither marked better (for some stats, as turnovers, the lower is), over a bar split between them. As ScoreMap has no team colors, the home side's color is the accent and the away side's a light gray (`#c8ced6`). A scoring play is bold on a faint accent tint. On a phone held upright (a panel up to 520 px wide), the tab names are in `caption`'s size, untracked, and the tabs share the bar's width, so every sport's fit on the screen, down to a 375 px phone (rugby's six the longest); elsewhere, where they don't all fit, each keeps its width and the bar scrolls.

Globe view / List view is the rail's last button on desktops and tablets, a group of its own; it shows the view it goes to: a list in globe view, its tooltip Show List view, and a globe in split view, Show Globe view. On a phone it sits at the globe's bottom right, and in globe view an event panel across the globe's foot covers it, while in split view it stays, the panel lying below the globe. The rail stays at the top right of the globe in both views.

## How an event's status shows

An event's status shows by **brightness and glow, not color** (ADR-0012). Color is the strongest signal on a map, so it's kept to stand for an event's sport, in the theme's color for it (`palette.sports`, ADR-0037), the same whatever its status. The events list's sport chips say which color is which sport. Disrupted events (postponed, suspended or canceled) aren't shown, so have no look (ADR-0021).

- **Live** glows widest and its small pin has a bright core.
- **Upcoming** glows less and is a little dimmer.
- **Final** has no glow and fades. In Past events, where every event is Final with none to stand apart from, nothing fades or dims: score cards, small pins, venue dots, trails and clusters all keep their full look.

In the dark theme Live small pins and card clusters have a luminous glow, Upcoming has a fainter glow, and Final has none. Every small pin is the same size whatever its status, 8.5 px across (2.5 px core with a 1.75 px ring), and every venue dot 10 px: a small pin is solid, a venue dot a ring around a dot, which reads smaller than a solid dot as wide, so the pin is smaller to look balanced. Live small pins have a crisp white `#ffffff` star core ringed in their sport color, while Upcoming and Final small pins are solid dots dimmed by status (`components.Pin.<status>.dim`), mixed toward the background's paper so they stay solid, as a score card fades: Live in the event's full color; Upcoming dimmed 35% and Final 60%, on small pins, venue dots, venue clusters and trails alike.

A score card fades by color, not by being see-through: its event's color, text and logos are mixed into its fill. A card of clear glass (see [Glass](#glass)) fades the same way, keeping its status look.

A score card shows its teams first, then, under a thin rule in the event's color, its clock line, centered. With "Score card" in Settings' Display section on Detailed (Compact unless the viewer picks it), a Live football or baseball event's Situation sits centered under the clock line, in `text.secondary`: football's down and distance and the spot ("3RD & 8   CLEM 11"), "& Goal" shortened to "& G", or "KICKOFF" in the same type, across the line, while it waits on one (no down, with a half or overtime about to start or after a try, a field goal made or a safety); baseball's bases as a small diamond, a runner's base lit in the event's color, then the count and three dots for the outs, those made lit. The clock line, the Situation and a ranked college team's poll place are 9.5 px (`--score-card-line-font-size`), the clock line in `subtitle2`'s weight. The down and the spot each keep room for the longest of their kind ("4TH & 10", "NAVY 44"), and the line is kept, blank, between plays, so the card keeps its size through the event; it's measured afresh when it gains or loses the line, as its event starts or finishes or the viewer switches between Compact and Detailed. At halftime a football card's clock line ("HALFTIME"), and between innings a baseball card's ("MID 7TH", "END 7TH", with no count whatever the feed still says), is centered in the room the two lines take, the card keeping its size for play to come; once Final, the card loses the line and shrinks to the Compact size. This was the user's pick of several rounds prototyped on December 9, 2026 (the detail as a line under the scores, then the clock moved down to join it, muted, centered and sized), preserved on the throwaway branch `prototype-score-card-details`.

A Live event's side in possession (football's team with the ball, baseball's and cricket's batting side, tennis's server) is marked on its score card by a small dot in the event's color, glowing faintly, just after its abbreviation, the score aligned right beyond it. Both rows of a card in a sport with possession keep a place for it, whoever has it, so the card keeps its size as possession changes; cards in other sports keep none. Its list card and its event panel mark it the same way, with a slightly bigger dot (6 px) just after the side's name, in the list card's sport color and the panel's color; a name too long for its room is cut short before the dot.

Each status still has its own color in the palette, though all three share brushed silver (`#cbd5e1`), so a theme that shows status its own way (a light theme, where glows barely show) can change them without a new setting. An event's sport color takes the place of its status's on the globe, while the event panel uses the theme's consistent `palette.secondary` accent and `contrastText`.

A status's color is the palette's; the rest of its look is each component's own, as MUI's components style each color they come in, so a component's settings hold all of how it looks:

| Setting | What it is |
| --- | --- |
| `palette.<status>` | The event's color, and the text written on it (see [The palette](#the-palette)) |
| `components.Pin.<status>.core.color`, `.radius`, `.opacity` | A small pin's bright core: its color, radius in pixels and opacity |
| `components.Pin.<status>.core.ring` | The width of the ring of the event's color around the core, in pixels (0 is no ring) |
| `components.Pin.<status>.glow.radius`, `.opacity` | The soft glow around a small pin: its radius out to where it's faded to nothing, and its opacity at the middle (radius 0 or opacity 0 is no glow). The radius also sets the room a small pin keeps clear of place names, glow or not |
| `components.Pin.<status>.dim` | How far the event's color is dimmed toward `palette.background.paper`, from 0 (not at all) to 1 (all the way), on its small pin, venue dot or venue cluster, and trail. A color the theme gives other than as #rrggbb isn't dimmed |
| `components.Cluster.<status>.opacity` | How opaque a card cluster showing as this status is: its disc, outline and count alike. A venue cluster dims instead, as a venue dot does (`Pin.<status>.dim`) |
| `components.ScoreCard.<status>.fade` | How far its score cards fade, from 0 (not at all) to 1 (all the way, a blank card). A card stays solid: its event's color (its outline, the rule over its clock line, its pointer and glow), its text and its logos are mixed this far into the card's fill. The selected event's card doesn't fade |
| `components.ScoreCard.<status>.glow.radius`, `.opacity` | How far and how strongly its score cards glow in its color (radius 0 is no glow). The CSS works out the rest from these: an inner glow 1.25 times as far at a third of the opacity |

The dark theme's:

| Status | Color | Pin core | Pin glow | Dim | Cluster | Card fade | Card glow |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Live | `#cbd5e1` | `#ffffff`, 2.5px, opacity 1, 1.75px ring | 14px at 0.48 | 0 | 1 | 0 | 11px at 0.68 |
| Upcoming | `#cbd5e1` | `upcoming.main`, 2.5px, 1, 1.75px ring | 8px at 0.2 | 0.35 | 0.9 | 0.15 | 4px at 0.25 |
| Final | `#cbd5e1` | `final.main`, 2.5px, 1, 1.75px ring | none | 0.6 | 0.55 | 0.45 | none |

The card fades are what the cards' opacities were before cards were made solid (1 minus 1, 0.85 and 0.55), so they look as close to that as a solid card can.

How status reaches the rest of the globe:

- **Clusters** show as the most prominent status among their events (Live, then Upcoming, then Final). A pin or card cluster glows as strongly as `components.Cluster.glowOpacity` times its status's pin glow opacity (0.85 in the dark theme), so a cluster of a status whose pins don't glow doesn't either. A cluster's color (disc, outline and glow; a venue cluster's dot and ring) is the event color its events share, or brushed silver (`palette.live.main`, `#cbd5e1`) when their colors differ; a venue cluster's is dimmed by the status it shows as.
- **Pulses** play in the event's color, over its small pin, score card or cluster alike. A score and a start play the same pulse: one small ring over a small pin or a cluster, and the card's edge lit over a score card, which doesn't move (a pop there made cards jump). A finish plays none; it celebrates instead (see [Where the theme reaches](#where-the-theme-reaches)).
- **The selected event** is outlined in `components.Selection.color`, white, apart from the sport colors of every other event (and its list card is outlined in it too), and its score card and trail are picked out as a hovered one's (see [Hover](#hover)).
- **Glow means an event.** Panels and controls have no glow: in the dark theme the event panel's glow has opacity 0, and their drop shadows are `transparent`, so they cast none (see [Glass](#glass)).

### The hot event indicator

With "Hot event indicator" on in Settings (on unless the viewer switches it off), a hot event (see [`GLOSSARY.md`](../GLOSSARY.md)) shows its indicator, a purple-blue breathing aura, gone as soon as it stops being hot. Switched off, no card, pin or cluster shows it, though hot events are still the first to get a card.

- A **score card** has **tinted aura glass**: its glass is tinted with the indicator's purple-blue spectrum that drifts slowly across it and back every 7 seconds. The tint is in the glass, under the scores and logos, so they stay crisp; a faint sheen lies over it, and the card's border is lit paler. Nothing around the card moves or glows.
- A **small pin** has a **breathing aura halo**: a soft purple-blue glow around its core and ring, with no hard edge, breathing smoothly in intensity as its hues drift across the spectrum once every 6 seconds, two brighter lobes circling inside it.
- A **card cluster** holding a hot event has the same halo around its disc, as faded as the cluster. A **venue cluster** has none, as its events' cards are on screen, indicators and all.

The indicator is in **its own purple-blue palette**, wherever it shows, so hot events look the same across leagues: the one place color doesn't say league (ADR-0012). With reduce motion on, every indicator stays visible and still; changing that setting while the app runs stops or resumes the motion.

| Setting | What it is | Dark theme |
| --- | --- | --- |
| `components.ScoreCard.hotIndicator.spectrum.pink`, `.yellow`, `.aqua`, `.blue`, `.violet` | The indicator's shared colors, in the order its gradient runs, on cards, pins and clusters | `#9333ea`, `#7c3aed`, `#3b82f6`, `#6366f1`, `#a855f7`, given directly |
| `components.ScoreCard.hotIndicator.tint` | How opaque the sheen tinting a hot card's glass is, 0 to 1 | 0.28 |
| `components.Pin.hotIndicator.size`, `.opacity` | How far a small pin's halo reaches beyond its core and ring (pixels), and how opaque it is | 9, 0.85 |
| `components.Cluster.hotIndicator.size`, `.opacity` | The same for card clusters, beyond the disc | 10, 0.85 |

The gradients' shapes, the card's sheen and paler border, the halo's lobes, and animation timing stay in code. The globe updates the pixels of each used indicator image in place; it keeps one image per size and color, and stops scheduling animation when the image is no longer used.

### Glass

Score cards are glass (ADR-0018): a pane the globe shows through, tinted with the card's fill (`components.ScoreCard.fill`). So are the rail's groups of buttons (and the top rail's, on local runs), as a score card's glass, tinted with its fill as solid as its frost (the rail groups casting no shadow, the lines between their buttons faint and straight across), and on a phone the globe's Globe view / List view button, a round button of the same glass with an icon (a globe for Globe view, a list for List view; on desktops and tablets it's the rail's last button). So, on a desktop and on a short screen on its side, is the score block of a field's or a fight card's event panel: the globe shows through it blurred, tinted with the score block's colors as solid as `components.EventPanel.frost` (0.55 in the dark theme), its outer edges lit by the panel's edge line; its scores sit on panes of the same glass, a faint light tint with a hairline rim, and its records are lifted off it. The rest of the panel, and the score block on a phone (where the venue's photo fills the panel), is solid. Feed, the phone Menu and the top rail's Scenario are glass menus, as iOS's are (ADR-0023): the globe shows through them blurred (26 px) and its colors deepened, under a dark tint (`rgb(28 31 38 / 0.55)`) with a sheen from the top, a hairline edge lit along the top, and a soft shadow, in `web/src/rail/rail.css`; their rows are large and rounded, a faint light fill under the pointer. A phone's Menu holds its drilled-in panels on the same glass, each solid itself; while the welcome tour's Your controls lights the Menu, its glass is solid too. Everything else over the globe is solid, its theme surface color with nothing behind it blurred, so its contents stay readable (ADR-0023): the rest of the event panel, the rail's panels (Settings and the Feedback panel), welcome tour panels, the no-pins message, the demo label, and tooltips. Pins are unchanged. Off the globe, list cards are frosted glass of their own, blurring the list behind them (see [The page and the events list](#the-page-and-the-events-list)).

A score card's glass has a **frost**, from 0 to 1 (`components.ScoreCard.frost`, 0.62 in the dark theme):

- at **0**, clear glass: the globe behind is sharp, its color lifted; the edges catch the light, brightest at the top left, with a faint sheen across;
- at **1**, opaque: the card's fill, solid.

In between, the fill is as solid as the frost, while the edges and sheen dim, and the card casts a soft shadow onto the globe in the background's color. The frost clears more than the fill: its header's tint, its status glow inside it and its mark plates clear with it too, so at 0 a card is only its edge, text and logos, and its outline and glow outside keep its status look (Live's glow, Final's fade). A score card's glass isn't blurred, whatever its frost: the globe behind it shows sharp under its tint (ADR-0018), so its frost is how solid that tint is.

Trails let the map show through by their own `opacity` (see [On the globe](#on-the-globe)), their glow keeping its own.

### Tooltips

Tooltips are drawn by the page, not the browser, whose own can't be styled: anything on the page with a `data-tooltip` shows it in a small panel (`web/src/tooltip/Tooltips.tsx`), centered above it, or below where there's no room (beside a rail button, level with it on its left, so it covers none of the others), after the pointer rests on it half a second, or at once on keyboard focus. It eases in from what it's for, or shows at once with reduce motion on, and goes on the pointer leaving, a press, Escape or a scroll. Text cut short with an ellipsis (the event panel's lines) has its tooltip only while it's cut short; on a touch screen, where nothing hovers, a tap on it shows the tooltip at once in place of what the tap would do, for 5 seconds or until the next press, and a second tap does what a tap does there. Text that fits takes taps as usual. The app sets no `title`, so the browser never shows a tooltip of its own; only the local-run tools keep the browser's.

### Hover

While the pointer is on a score card, its event is picked out: the card's border is bolder, and so are its trail and the venue dot the trail ends at, the dot lit in a glow of the event's color, and the dot on the card where the trail meets it is bigger. Its settings are `components.Hover`: `card.borderWidth` and `card.solid` (whether a card frosts over fully, as if its frost were 1, written to CSS as `1` or `0`), `trail.width` and `.opacity` (the hovered trail's own, in place of the trail's opacity; the venue dot's ring takes the width too), `venue.radius` and `.glow.radius`, `.opacity`, and `cardDot.radius`. The bolder border is drawn as a ring around the card, so a hovered card keeps its size and never moves. The card eases into its hover look, or changes at once with reduce motion on; the trail and dot change at once. The selected event's card and trail keep this look for as long as it's selected, so it shows on touch screens too, where a tap selects; selection's outline is drawn around it as well. Deselecting it, or selecting another event, returns it to normal.

### Focus

Every control on the page — buttons, links, inputs, tabs, score cards, card clusters and small pins — shares one focus ring (`:focus-visible` in `web/src/base.css`), shown only for keyboard focus: a `shape.borderWidth.medium` solid outline in `palette.text.primary`, offset outward by `shape.borderWidth.medium` (drawn inward by the same width on controls flush against a clipped edge, such as rail buttons, list rows, close buttons, and tabs, so the ring is never cut off). The bare globe takes focus but shows no ring: around the whole globe, it read as the page being selected. Card clusters and small pins take the same ring as a circle around their disc or dot.

## Typography

The page's text is one font family, `typography.fontFamily`, in **type styles**, MUI's typography variants: each a `fontWeight` (1 to 1000), a `fontSize` in pixels and a `letterSpacing` in ems. The page's CSS chooses which type style each kind of text is, as a component's styles choose a variant in MUI; a theme changes how a type style looks, not which one a thing uses. Some text takes a style's weight but stays at the size of the text around it (a score card's team abbreviations and scores), or a style's size in another's weight (the event panel's close button).

| Type style | Which text | Dark theme |
| --- | --- | --- |
| `h6` | Scores on the event panel; a score card's scores take its weight; the event panel's and the rail's panels' close buttons and the loading screen's message take its size | 700, 20 |
| `subtitle1` | Team names on the event panel; Settings' section names (Display, Leagues, Extra), each over a card of its rows, rounded and faintly lit with a line between rows (but not within Leagues), Settings a little wider than the other panels to hold them; the name heading Settings, over a line, with a close button at its right, pinned as they scroll (Feed, a glass menu over its button, and Feedback, with its Cancel, have none); a score card's team abbreviations take its weight | 700, 16 |
| `subtitle2` | A score card's text and the loading screen's message take its weight | 600, 12 |
| `body1` | Body text | 400, 16 |
| `body2` | The event panel (its close button takes its weight), the rail's panels, the scenario clock and the loading screen's error | 400, 14 |
| `button` | Buttons: league chips, card count's (joined as one toggle button group), the scenario pill and the scenario it has on | 600, 14 |
| `caption` | Secondary lines: the event panel's notes and stream links, the counts and hint in Leagues; tooltips; the event panel's tab names on a phone held upright take its size | 400, 12 |
| `overline` | The event panel's headings: its league and labels, tracked out, the clock's period and the stats' categories; a sport's name in Settings, and the events list's section titles, in capitals | 700, 12, 0.14em |
| `footnote` | The event panel's labels on a phone | 400, 11 |
| `small` | A score card's text: its team abbreviations and scores, in their own weights, and the rest in `subtitle2`'s | 600, 10 |
| `tiny` | The smallest on the page | 400, 9 |

`footnote`, `small` and `tiny` are ScoreMap's own, smaller than MUI's `caption`. Score cards are kept small so more of them fit on the globe, a phone's above all: this is variant B of the comparison preserved on the throwaway branch `prototype/smaller-cards`, chosen by the user on November 12, 2026, for every screen size. The dark theme writes everything in `'Open Sans Variable', 'Open Sans', sans-serif`, so the app looks the same on Windows, Mac and phones. The theme gives only the family: the font itself has to be loaded by the app. Open Sans is bundled with it (`@fontsource-variable/open-sans`, imported in `web/src/main.tsx`, weights 300 to 800), so a theme using another web font needs its loading added in code. Scores keep their digits lined up as they change: the CSS asks for tabular figures, and Open Sans's figures are already tabular.

Text on the globe is drawn in other fonts (see [Text on the globe](#text-on-the-globe)), but its sizes are type styles' sizes.

On a list card, team names are `body1` at `subtitle2`'s weight and scores `h6`; its league, status and section titles are `footnote` and `overline`, in capitals; its situation line and foot are `caption`.

## Spacing and shape

- **`spacing`**: the spacing unit, in pixels: every padding, margin and gap on the page is a number of them, as MUI's `theme.spacing(n)` gives one. The CSS writes `calc(3 * var(--spacing))`. Cards stay tight on a unit or less and panels roomy on more, from the same unit. The dark theme's is 4, so its spaces are 1, 2, 3, 4, 6, 8, 12, 16, 24 and 32 pixels (a quarter of a unit to 8).
- **`shape.borderRadius`**: the corner radius, in pixels, every corner is a number of (below), as MUI's `sx` takes `borderRadius: 2`. The dark theme's is 4. Circles (clusters) stay circles whatever it is.
- **`shape.borderWidth.thin`, `.medium`, `.thick`**: the page's borders and dividers. The score card's border and the rule over its clock line, dividers, league chips, the rail's panels' outline and the event panel's top edge are `thin`, a color swatch's ring and the outline of the welcome tour's choices on Welcome `medium`, a map type's picture's frame `thick`. The dark theme's are 1, 2 and 3.

### Corners

Each component's corners are a number of corner radii, or `"pill"`, round enough to make any control a pill:

| Setting | Which corners | Dark theme |
| --- | --- | --- |
| `components.ScoreCard.corner` | A score card's | 1.75 (7px) |
| `components.EventsList.card.corner` | A list card's | 3.5 (14px) |
| `components.EventPanel.corner` | The event panel's | 3.5 (14px) |
| `components.Menu.corner` | A menu's: the rail's groups, buttons and panels, the Feedback panel's text box, a tooltip. A glass menu's corners are 26px instead, its rows' 18px, as iOS's are | 2 (8px) |
| `components.MenuItem.corner` | An item's in a menu | 1.5 (6px) |
| `components.Controls.message.corner` | A message's, such as "No events right now." | 2 (8px) |
| `components.Controls.corner` | A control's: a speed key, league chips, the Feedback panel's buttons | `pill` |

On a phone (640px wide or less) the event panel sits flush at the bottom with square corners.

### Logos and marks

Every team logo, on a score card, a list card and in the event panel, sits straight on the card or panel, with no plate behind it. A team with no logo (ESPN gives none for most college basketball opponents from outside Division I), or whose logo won't load, shows its **mark** instead: its abbreviation's first letter, bold, on a **plate**, a light block that sets it apart from the card's fill and the panel. On a score card and in the event panel the letter is in the card's fill or the panel's score block color, its plate solid however frosted the glass is; a list card shows the same mark on its own rounded, faint plate. A missing flag leaves its space empty, with no plate. A score card's logo or mark fades into its fill as the card fades.

| Setting | What it is | Dark theme |
| --- | --- | --- |
| `--score-card-logo-plate-fill`, `--event-panel-logo-plate-fill` | A mark's plate | `#f8fafc`, `#f8fafc` |
| `--score-card-logo-plate-padding`, `--event-panel-logo-plate-padding` | The space around a logo or mark on each side, which a mark's plate fills | `1px`, `1px` |
| `--score-card-logo-plate-corner`, `--event-panel-logo-plate-corner` | A mark plate's corners | `2px`, `4px` |

A logo is ESPN's for dark backgrounds where its feed gives one (the US leagues: football, basketball, hockey and baseball); elsewhere it's ESPN's usual one, drawn for a light background, so a dark logo there (a black or navy crest) can be hard to see on the dark cards and panel.

## Other sizes

Sizes that aren't a type style's, a number of spacing units or of corner radii are free values: pixels, any number from 0 up (an offset may be negative), or ems where a size goes with its text and should grow with it (letter spacing, which may be negative, and boxes sized to their characters). The dark theme keeps the look before it for all of these. A size from the window's height is in `dvh` (the window as it is) or `svh`, never `vh`, which on iOS Safari is taller than the window while its toolbar shows; a unit test (`web/scripts/viewportUnits.test.ts`) fails on a `vh` in `web/src`.

### On the globe

| Setting | What it is | Dark theme |
| --- | --- | --- |
| `components.Globe.<line>.width` | A line's width by zoom, for `coastlines`, `countryBorders`, `stateLines` and `disputedBorders`: a width at each of some zoom levels (`{ "2": 0.7, "8": 1.2 }`), growing evenly between them; one zoom level is a fixed width | coastlines 0.7 to 1.2 (zoom 2 to 8), country borders 0.75 to 1.4 (2 to 8), state lines 0.55 to 1.0 (3 to 8), disputed borders 0.8 |
| `components.Globe.disputedBorders.dash` | The disputed borders' dash pattern: the lengths of the dashes and the gaps between them, in line widths, at least two | `[2, 2]` |
| `components.Globe.halo.inner.blur`, `.spread`, and `outer`'s | How far each of the halo's glows blurs and spreads, growing with the globe on screen: `{ share, max }`, that share of the globe's radius on screen, but never more than `max` pixels | inner blur 0.065 up to 24, spread 0.007 up to 3; outer blur 0.22 up to 84, spread 0.025 up to 12 |
| `components.PlaceNames.<kind>.outline.width`, `.blur` | The outline around a place name's letters | 2 and 0.5; state names 1.5 and 0.5 |
| `components.PlaceNames.city.dot.radius`, `.ring` | The dot where a named city is, in the city name's color, and the ring around it in the name's outline color | 2.25 and 0.75 |
| `components.Cluster.radius` | How far a card cluster's disc reaches, outline and all | 8 |
| `theme.cluster` glow | A card cluster's halo extends as far beyond its disc as the small pin's halo extends beyond its edge (`theme.cluster.glowOpacity` scales the status pin glow opacity) | 0.85 |
| `components.Cluster.outlineWidth` | A cluster's outline | 1.5 |
| `components.Cluster.glowOpacity` | A cluster's glow, as a share of its status's pin glow opacity (0 to 1) | 0.85 |
| `components.Trail.width`, `.opacity` | A moved score card's trail back to its venue, in its event's color dimmed by its status: its width, and how opaque it is, below 1 letting the map show through | 1.25, 0.65 |
| `components.Trail.glow.width`, `.blur`, `.opacity` | The soft glow along a trail | 4, 3, 0.24 |
| `components.Trail.venue.radius` | The dot at the trail's venue | 1.75 |
| `components.Trail.venue.ring.radius`, `.width` | The ring around that dot. A venue cluster is the same dot and ring. The ring is drawn outside its radius, so a venue dot reaches 5 px | 4, 1 |
| `components.Trail.cardDot.radius` | The dot in its event's color on a score card's edge where its trail meets it, so it's plain which card a trail is | 2 |
| `components.Selection.width` | The selected pin's ring and score card's outline. The ring reaches as far out whatever its width | 2 |
| `components.Hover.trail.width`, `.opacity` | A hovered card's trail, and its venue dot ring's width (see [Hover](#hover)) | 2.5, 1 |
| `components.Hover.venue.radius` | A hovered card's venue dot | 2.5 |
| `components.Hover.venue.glow.radius`, `.opacity` | The glow around that dot, in its event's color | 12, 0.6 |
| `components.Hover.cardDot.radius` | A hovered card's dot where its trail meets it | 2.75 |
| `components.Pulse.size.pin`, `.cluster` | How wide a pulse's ring starts, over a small pin and over a cluster | 16, 23 |
| `components.Pulse.ring` | How thick a pulse's ring is | 3 |

### On the page

The event panel opens with its score, venue and bottom tab bar. The league sits above the scores. The event clock is over the venue's photo: on desktop at its top left, its time in big type under the period in words ("2nd Quarter", see `web/src/panel/panelClock.ts`) and a red dot while it runs; on a phone, smaller, beside the venue. Long names use an ellipsis with the full text on hover or tap. The close button sits in the panel’s upper-right corner. On a phone, over the venue's photo, the league and the close button are in the main text color, lifted off the photo by a dark shadow.

The **Watch** tab opens with one line above the highlights, scrolling with them in the tab's pane as any tab's content does. On the left are the TV icon a list card has by its networks, then the broadcast networks in quiet caption text ("ESPN · Prime Video"), cut short with an ellipsis, with the full list on hover or tap, when the line needs the room. On the right is a round pill for each streaming service those networks are on (each service's own wordmark, made light where it's dark, in `web/public/watch/`), then StreamEast and the event's page on ESPN, in that order. The line shows only available networks and links, and goes away when there are none. The highlights are slim rows: a small picture, the title on one line, and its length and Watch on ESPN under it. A highlight's player opens with focus on itself, not on its ×, so nothing in it looks picked until Tab is pressed. The user picked this look, variant B of four prototyped on December 9, 2026, preserved on the throwaway branch `watch-tab-proto`.

On desktop the score block is glass (see [Glass](#glass)), with the venue photo cropped to the area beside its slanted edge. On narrow screens, the photo is behind the score and venue rows, with the same crop while another part of the panel changes height. The photo uses `components.EventPanel.photo.opacity`; a faint glow fills its place when there is no photo. Every event's panel is the same size, whatever its sport. A field’s whole leaderboard is in the score block, a line each, scrolling within the two-line height a team game's two rows take. A fight card’s bouts are in a band below the header, of a fixed height (`--event-panel-band-height`) that the open tab gives up, scrolling for the rest. The panel edge uses `text.primary` at 18%, and when a team scores, its row lights up (see [Where the theme reaches](#where-the-theme-reaches)).

Selecting a tab slides its content up above the tab bar over 220 ms. The down chevron collapses it. The tab bar stays at the foot of the panel, a dock of the tabs' names, the open one marked by a purple-blue gradient pill (`--events-list-on-start` to `--events-list-on-end`); the details and sport-specific band can scroll when space is tight. The tabs' contents have no titles. The score by period sits on its own card in the middle of its pane, without logos, the period being played and the leading side's total in the panel's accent color (`palette.secondary.main`); it fits nine innings and the total on a phone, upright or on its side, and anything wider scrolls inside the card. Football's drives are a card each, across the whole pane on a desktop, its team, outcome, plays, yards and time, and start and end in one line; stacked on a narrow panel. A drive with plays opens with a click (a chevron by its name turns up) to list them under it, first to last, as many drives open as the viewer likes: each play's quarter and clock and down and distance in small quiet text over what happened, a scoring play in the game's color and bold, a turnover marked "Turnover". Player stats show each category once, both teams side by side (one over the other on a narrow panel); in football, one team at a time, picked in a team selector above them: a pill with a half for each team, its logo and nickname ("Texans"), the picked half lit in the purple-blue gradient of an on control (as the rail's Feed button is on a day of Past events), sliding to the other half over 220 ms when it is picked (at once with reduced motion), and the other dark with quieter text. Each category is headed with the team's logo and location ("Houston Passing") in bold. A team without a nickname or location (one written into a scenario that the team list lacks) shows its full name in their place. With reduced motion, opening and collapsing are immediate, and the clock's dot doesn't pulse.

The user picked this look, variant D of four prototyped on November 21, 2026 with their tweaks, preserved on the throwaway branch `phillipbritain/game-panel-polish-prototype`.

| Setting | What it is | Dark theme |
| --- | --- | --- |
| `components.Hover.card.borderWidth`, `.solid` | A hovered score card's border width, and whether it frosts over fully (see [Hover](#hover)) | 2.5, on |
| `components.ScoreCard.header.letterSpacing` | How far apart the letters of a score card's clock line are spaced, in ems | 0.06 |
| `components.Controls.off.opacity` | How opaque a speed key that's off, and a rail button that can't be used (zoom at its limit) are, 0 to 1 (a speed key that's on, or under the pointer, is opaque) | 0.6 |
| `components.LoadingScreen.dim.opacity` | How opaque the cut-off note's dim is over the globe, 0 to 1 (the loading screen is solid) | 0.6 |
| `components.LoadingScreen.glow.radius`, `.opacity` | How far the glow around the loading screen's message reaches, and how strong it is, 0 to 1 | 14, 0.45 |
| `components.WelcomeTour.dim.opacity`, `.arrow.width` | How opaque the welcome tour's dim is over the globe (in the background's color, under a step's panel and around its spotlight), 0 to 1, and how wide the flowing arrow from a step's panel is | 0.6, 2.5 |
| `components.WelcomeTour.choice.topEvents`, `.myLeagues`, `.everything` | The outline of each of Welcome's choices, a color of its own so the three tell apart; it stays on hover, which lights the choice behind | `#a78bfa`, `#68707d`, `#22f58a` |
| `components.Sky.stars.size.small`, `.large` | The stars in the sky around the globe, small and large | 1, 1.5 |
| `components.EventPanel.photo.opacity` | How opaque the venue's photo is behind the venue (on a phone, behind the header), 0 to 1 | 0.4 |
| `components.EventPanel.watch.pill.height`, `.tint`, `.outline` | A watch link's pill's height (28 on a phone), and how much of the text color is used for each pill's fill and edge | 30, 0.07, 0.1 |
| `components.EventPanel.watch.logo.width`, `.height` | The largest a watch link's logo can be | 64, 15 |
| `components.EventPanel.size.width` | The event panel's width at most | 900 |
| `components.EventPanel.size.height` | The score and venue header’s minimum height on desktop | 128 |
| `components.EventPanel.size.scoreBlock`, `.slant` | The score block's maximum width (also capped at 58% of the desktop panel, room for nearly every college team's full name), and how far its right edge slants | 504, 16 |
| `components.EventPanel.size.logo` | A team's logo | 28 |
| `components.EventPanel.size.close.width`, `.height` | The close button, in the panel's top right corner | 30, 26 |
| `components.EventPanel.size.scoreWidth` | A team's score box at its narrowest, in ems of its digits: wide enough for three, so a score of 100 moves nothing. A longer score (cricket's "170/6") widens every row's box alike | 2.6 |
| `components.EventPanel.size.clock.large`, `.small` | The event clock's time over the venue's photo: large on a desktop while it runs; small on a phone, and for a period, a start time or a final result in its place | 30, 22 |
| `components.ScoreCard.size.minWidth` | A score card's base minimum width. ScoreMap gives pinnable cards three extra pixels in the dark theme to fit the clock line beside the pushpin | 64 |
| `components.ScoreCard.size.logo` | A team's logo on a score card | 12 |
| `components.ScoreCard.size.venueGap` | How far above its venue a score card sits, and how near it may come when moved aside, its trail between (the globe places cards by this) | 16 |
| `components.ScoreCard.size.nameClearance` | How far score cards keep clear of the letters of a city named for an event (its outline included; the globe lays cards out by this) | 4 |
| `components.Rail.size.button`, `.icon` | A button on the rail (and the Globe view / List view button), and its icon | 44, 24 |
| `components.Rail.size.mapType` | Each map's picture in Settings' Map type, square: a tile of the satellite map's imagery, and the plain map drawn small in the globe's land, sea, coastline and border colors | 64 |
| `components.Rail.size.width`, `.allLeagues` | A popover's width (on a phone, all the width left of the rail) and the Feedback panel's, the "All leagues" chip's height | 320, 32 |
| `components.Rail.size.countWidth` | The narrowest a count of leagues is, in ems | 3.2 |
| `components.Controls.size.key`, `.icon` | A speed key and its icon | 34, 14 |
| `components.LoadingScreen.rocket.size` | The loading screen's rocket, its box across | 64 |
| `components.LoadingScreen.dot` | Each dot of the loading screen's closing ellipsis, across | 5 |

## Text on the globe

MapLibre draws place names and cluster counts with glyphs from OpenFreeMap’s Liberty style ([ADR-0006](adr/0006-map-fonts-from-openmaptiles.md)), configured in `theme.placeNames` and `theme.cluster.count` (`web/src/theme/tokens.ts`) using faces from `web/src/theme/globeFonts.ts`:

| Setting | Which text | Dark theme |
| --- | --- | --- |
| `theme.placeNames.<kind>.font` | A kind of place's name | city `Noto Sans Regular`, state `Noto Sans Regular`, country `Noto Sans Bold` |
| `theme.placeNames.<kind>.size` | Size by zoom, reading type-style pixel sizes from `tokens.css` | city `caption` at zoom 4, `body2` at 7, `h6` at 11; state `footnote` at 3 to `body2` at 8; country `footnote` at 1 to `body1` at 4 |
| `theme.placeNames.<kind>.letterSpacing` | Letter spacing in ems (state and country names are uppercase) | city 0, state 0.18, country 0.12 |
| `theme.cluster.count.font` | Count on a card cluster | `Noto Sans Bold` |
| `theme.cluster.count.size` | Count size, reading `--typography-small-font-size` from `tokens.css` | `10` |

## Changing the look

- **CSS-only look** (surfaces, text, spacing, borders, panels, rail, events list, loading screen, welcome tour): edit shared design tokens in [`web/src/theme/tokens.css`](../web/src/theme/tokens.css), or the co-located feature stylesheet under `web/src/` (`base.css`, `panel/eventPanel.css`, `globe/scoreCard.css`, `rail/rail.css`, `eventsList/eventsList.css`, `panel/gameDetailsPanel.css`, `loading/loadingScreen.css`, `welcomeTour/welcomeTour.css`, and so on — all imported in cascade order from `web/src/index.css`).
- **Globe, Canvas or layout look** (map layers, pins, clusters, trails, sport colors, card layout gaps): edit [`web/src/theme/tokens.ts`](../web/src/theme/tokens.ts). Values shared with CSS are read straight from `tokens.css`, so editing them in `tokens.css` updates both CSS and the globe together.
- **Try it on a local run**: Vite reloads changes immediately. To see the loading screen, use the `slow-initial-load` scenario ([scenarios](scenarios.md)). Check the `worldwide`, `crowded` and `edge-cases` scenarios zoomed out and in, with the event panel and rail popovers open, and at phone width.
- **Run checks**: `npm run lint`, `npx tsc -b`, and `npm test` in `web/` verify types, token references, and core behavior. No test asserts a choice of look (#141).

### What stays in code

Some of the look is in code on purpose, as behavior or layout rather than tokens:

- motion: durations, easings and the shapes of the animations, including the sizes and opacities inside their keyframes;
- how a score card's glass works out from its frost (see [Glass](#glass)): how bright the edges and sheen are, and the shadow it casts; and the event panel score block's: how far it blurs, its lit edges, and its score boxes' panes and lifted records;
- the event panel's fade behind each line on a phone;
- the starfield's pattern (where each star sits in its tile, how bright it is, the tile's size) and skew angles;
- layout: line heights, percentages, and slots sized in lines (`lh`, such as the event panel's room for two lines of a venue);
- score card and pin footprints, card layout distances (`cardLayout.ts`), how far the selected pin's ring reaches, and where a city's name sits from its dot (`cityNameOffset` in `placeNames.ts`) and where it wraps (as the base map style has them);
- that a glow on the globe (a small pin's or a card cluster's) fades out all the way to its edge (`circle-blur: 1`): how far it reaches and how strongly it glows are in `tokens.ts`;
- the hot indicator's drawing: its gradients, and its highlights' pace (see [The hot event indicator](#the-hot-event-indicator));
- icons' drawings: their shapes and line widths, in the units of their own `viewBox`, which the CSS sizes to the tokens' sizes;
- which kinds of place are named in capitals (states and countries);
- that a text box is at least 16px on a touch screen, so Safari on an iPhone doesn't zoom the page in on focusing it;
- which type style, how many spacing units and which border width each thing on the page uses (the CSS), and which status is most prominent and draws on top (`web/src/globe/statusLook.ts`).
