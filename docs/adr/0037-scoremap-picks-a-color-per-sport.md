# ScoreMap picks a color for each sport

ADR-0017 let viewers pick a color for each sport and league, from twenty, in Display Settings, an event showing in the theme's color for its status when none was picked. Few viewers are likely to want that, and the pickers took up most of Display Settings: a list of every sport and league, each with a swatch, a grid and a clear control. The new look (#519) also wants a legend of what each color means, which a viewer's own picks would make a list of its own for each viewer. So ScoreMap picks instead: the theme gives each of ScoreMap's eleven sports one fixed color (`palette.sports` in the theme's JSON), and every event shows in its sport's color, whatever its league or status. A sport the theme has no color for takes the theme's accent. This supersedes ADR-0017.

An event's color still comes from one function, now of the event and the theme alone (`gameColor` in `web/src/settings/gameColor.ts`), which everything that draws an event reads: its small pin, score card, trail and pulses, its list card, the legend and the event panel.

## Consequences

- Color stands for sport, not league: two leagues of one sport share their color (ADR-0012 said "likely by sport"). The list's sport chips and the legend name each color.
- Status still shows by glow and brightness (ADR-0012): a sport's color is the same for a Live, Upcoming or Final event, which glow and fade as before. The palette keeps a color for each status; Live's is the theme's accent, which a cluster of events of different sports shows in, as before (#177).
- The colors viewers picked (`sportColors`, `leagueColors`) are ignored when their saved settings load, and the pickers and "Reset colors" leave Display Settings. A viewer who had picked colors sees the theme's.
- The colors are the theme's, checked with it (ADR-0011): a theme without a color for every sport is rejected. They were picked to stand apart on the theme's deep violet globe; which they are, and how they were picked, is in `docs/style-guide.md`.
- Text written on an event's color (the event panel's progress line) is still the theme's light text or its dark surface, whichever stands out more, so a sport's color needs no `contrastText`.
