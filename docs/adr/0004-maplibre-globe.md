---
status: superseded by ADR-0042
---

# MapLibre GL for the globe

The globe is rendered with MapLibre GL's globe projection over vector map tiles, not a three.js textured sphere such as globe.gl. A realistic textured Earth looks more striking, but it blurs when zoomed in and has no built-in borders, place labels or clustering. ScoreMap needs crowded areas to stay readable and needs clear borders and city names for its geography goal. A satellite style can be added later as an alternative map style.

Revisited in October 2026, when the default light map style didn't feel right. A globe.gl prototype (branch `prototype-globe-gl`) tried a photographic day Earth, a night-lights Earth and a plain dark globe with border lines. The dark globe won on looks, but in globe.gl the photographic Earths blurred close in, place names would need hand-built overlap handling, and so would clustering. So the globe stays on MapLibre and takes that look instead: the tiles' data drawn as a plain navy globe with thin light coastlines, borders and state lines, warm cream place names (ADR-0006), a starry background and an even blue glow. MapLibre's own atmosphere is lit from one side and can't be recolored, so the glow is a circle drawn behind the map.

A satellite map came in November 2026, as a viewer's choice beside the plain one, from EOX's cloudless imagery (ADR-0022), and went in December 2026 (ADR-0040). The tiles went then too: the globe is now drawn from Natural Earth's files built with the app (ADR-0041), still by MapLibre.

In December 2026 the owner chose to replace MapLibre with a globe renderer of our own (ADR-0042), which draws the same globe faster and with far less code.
