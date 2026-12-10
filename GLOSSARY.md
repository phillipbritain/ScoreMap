# ScoreMap

A globe showing sports events happening around the world, with live scores, so fans can follow events visually and learn where things happen.

## Language

**Sport**:
A discipline such as football, basketball, soccer or cricket. Sports group leagues in Settings on the rail, each lit in its color. ScoreMap is for viewers in the US, so football means American football, and soccer is soccer. Rugby means rugby union.
_Avoid_: American football, football (for soccer), rugby union (say rugby)

**League**:
A competition whose events ScoreMap shows, such as the NFL, NCAA Football, the Premier League or the World Cup. A league belongs to exactly one sport, and it is the unit users show or hide in Settings on the rail.
_Avoid_: Competition, tournament, conference (a part of a league), governing body (e.g. "NCAA" or "FIFA" alone)

**Conference**:
A group of teams within a college league, such as the SEC or the ACC in NCAA Football, as ESPN groups them. In Settings on the rail, and in the welcome tour's My Leagues, a viewer can narrow a league with conferences to some of them: it then shows only its events with a team, either side, in a chosen one.
_Avoid_: Division, group (ESPN's word for it in its feed)

**Event**:
A scheduled contest in a league at one venue, between two sides, among a field, or made up of bouts. ScoreMap tracks a tennis match, an F1 race, a golf tournament, and a UFC fight card as one event each (ADR-0020, ADR-0032).
_Avoid_: Game, match, fixture, race (as generic terms for all events)

**Tournament**:
In tennis, the week or two of matches a league plays at one place, such as the Rolex Shanghai Masters in the ATP: each match is an event, and the tournament groups those matches within the league. In golf, the four rounds a field plays at one course, such as the Mexico Open, which is itself one event.
_Avoid_: Competition

**Side**:
One of the two competing in an event or a bout: a team, a fighter, or in tennis a player or a doubles pair.
_Avoid_: Competitor, participant, opponent

**Field**:
Everyone competing in an event that has no two sides, such as a NASCAR race, an F1 race or a golf tournament, ranked by position.
_Avoid_: Grid, leaderboard (that's the field as the event panel lists it), competitors

**Entrant**:
One of a field: a driver, or a golfer.
_Avoid_: Competitor, player, driver (for any entrant), runner

**Fight card**:
A UFC event made up of bouts at one venue on one night, with the main event last.
_Avoid_: Card (alone, which is a score card), event, show, fight night

**Bout**:
One fight on a fight card, between two sides.
_Avoid_: Fight, match

**Top event**:
An event ESPN lists in its Top Events, the events it picks as the most important right now across every sport, as its front page shows them. Top Events (a button on the rail split in two, a half for Top Events and a half for My Leagues, or two rows under Show in the phone Menu, the one showing checked) shows only these, whichever leagues are switched off; My Leagues shows the viewer's own leagues.
_Avoid_: Featured event, highlight, hot event (ScoreMap's own, by the score and time left)

**Running game board**:
One shared set of events being kept current for its viewers, including their first snapshot and the changes that follow. Real events (or the local scenario) have one running game board; a demo has its own, shared by every demo viewer (ADR-0019).
_Avoid_: Per-viewer board, poller (for the whole running game board)

**Pin**:
The marker for one event on the globe, placed at the event's venue. An event whose venue isn't placed yet (its lookup still running, or finding nothing) has no pin, though it is in the events list. Not to be confused with a pinned event, which the viewer pins (see Pinned event).
_Avoid_: Marker, dot, icon

**Score card**:
At any zoom, the panel a pin shows as, a little above the event's venue with a trail down to it, with the teams and the score (for a field, its top three; for a fight card, the bout on now) and under them a line on the event's progress, or its start time before it starts. It's Compact unless the viewer picks Detailed in Settings, which adds a Live football or baseball event's Situation under that line. Every event whose venue is on screen, on the side of the globe facing the viewer, has one, up to the card count; past it, or with no room, its event is in a card cluster or shows as its small pin. When cards would overlap, some are moved aside, their trails following them. An event whose venue is off screen or behind the globe has no card, but the selected event.
_Avoid_: Tile, label, badge, card (alone, outside the globe's code)

**Pinned event**:
An event the viewer pins, from its list card or its score card, to keep it to hand: it tops the events list, under Pinned, and has a score card in both views, in split view as one of the only events that do and in globe view with first claim on the card count, the card holding its position relative to its venue. Pinned events are kept in the order they were pinned, saved in the browser so they last across reloads, until the viewer unpins one or its event leaves the globe. Pinning acts on the event, not its pin: a pin is the event's marker on the globe, which every event has, pinned or not.
_Avoid_: Pinned score card, pinned card, saved event, favorite

**Trail**:
The line from a score card to its event's venue, starting at a small dot in its event's color on the card's edge and ending at a ringed venue dot. Drawn as a transit map's line: across, up or down and at 45°, its one bend rounded off. It leaves its card straight out or at 45°, never along the card's edge, where it crosses the fewest other cards and trails.
_Avoid_: Pin (for the venue dot), pointer, leader line

**Cluster**:
Events shown as one marker because there's no room to show them apart: a card cluster, with a count, or a venue cluster. It splits apart as you zoom in. Clicking a card cluster brings its score cards into the current view where they fit; in split view, where only pinned events have cards, it zooms in on the cluster only until it splits in two, all its venues still in view; clicking a card cluster that's left does the same again. Events at the same venue never split, so a cluster of only those zooms in on it all the way.
_Avoid_: Crowd, bubble, group, stack, pile

**Card cluster**:
A cluster of events whose score cards have no room on screen even after nearby cards are moved aside, or that are past the card count: where it's busy, a screen shows at most as many cards as the viewer's card count allows, for the events most worth watching (those near the middle of the screen first, then hot events, other Live events, Upcoming and Final, ranked teams first), with priority for pinned events and events the viewer asks to reveal. It depends on room for cards and that count, not on how close the pins are; but in split view, where nearly every event shows as its small pin, only pins that would overlap gather into one. A card cluster that a venue cluster, venue dot or other card cluster would overlap takes them in: it counts all their events, their trails meet at it, and clicking it gives those events priority in the current view. It always holds two or more events: an event with no room for its card that nothing else would overlap shows as its small pin instead. Clicking the small pin brings its score card back where it fits; in split view, it opens the event's event panel.
_Avoid_: Crowd, cluster (when it matters that it's cards)

**Card count**:
How many score cards a screen shows at once where it's busy, picked in Settings on the rail: Fewer (10 on a phone, 20 on a wider screen), Default (20, 30) or More (30, 40). The rest are in card clusters. Fewer cards means fewer trails.
_Avoid_: Card density, max cards (to the viewer)

**Venue cluster**:
A cluster where score cards' trails meet, in place of their venue dots, which would overlap. Its events' cards are already on screen, so it shows no count, and selecting it does nothing.
_Avoid_: Trail cluster, cluster (when it matters that it's venues)

**Card layout**:
Where each event's score card goes on screen, and which events gather into card clusters or venue clusters or show as their small pins, worked out from the last frame while the camera moves or an action changes which cards should show. Under “Card placement priority” in Settings, Venue proximity is the default and lets cards move back toward their venues when room opens up. Fewer shifts keeps each card's offset from its venue while the spot fits and uses the nearest open spot to the prior placement when the card must move. With the camera still, cards hold their places until the viewer pins or reveals a card or changes the card count. Their trails hold their routes unless gathering moves a trail's endpoint relative to its venue. A card keeps the size it was first drawn at. When cards are first laid out, those moved aside around a city are handed round their spots so they go round it in the same order as their venues, and their trails don't cross.
_Avoid_: Card placement (for the whole of it: placing is only where the cards go), arrangement

**Settling**:
How the globe comes to rest after a change from outside the score cards: the events shown, the selection, the card count, pinned or revealed events, the camera, the theme, the city list or labels, or the map type. Each kind of change has its own effect: most lay the cards out afresh, frame after frame, each starting from the last, until they stop moving or, after about a second, give up and hold where they are; a change to the map alone (the map type) only waits for the map to draw again. The globe is settled while it's still; Ready is the first time it is, with events on it, or would be but for score cards that gave up.
_Avoid_: Ready (for any later settling), loaded

**Event panel**:
The view of one event, opened by selecting its pin, score card or list card. It shows the score, clock and venue, across the bottom of the globe in either view; an event of two sides has the teams face to face at its top, their scores either side of the clock, and while Live its Situation under the clock, so it's seen on every tab. The event details always show above the tab bar, opening on the first tab; they can't be minimized. Watch shows broadcast networks, links to the streaming services they're on, stream and ESPN links, and highlights. Refreshing the page keeps the open event and its tab, kept in the browser tab rather than the address, until the tab closes. It's the same size for every sport: a field’s leaderboard scrolls in the score block, two lines tall, and a band lists a fight card’s bouts, taking its room from the open tab.
_Avoid_: Game panel, popup, detail page, modal

**Event link**:
The name an event is known by on the running game board and in Past events alike, made of its league and its ESPN id (`nfl-401772938`). A refresh keeps the open event panel's event link, and the page opens that panel again: from the board or the Past events day it was open on, or, when they no longer have it, from the server, which looks the event up by its link. It doesn't come back once it has gone Final since its panel opened (the board then has moved on), is Disrupted, or isn't on the Past events day being reopened; nor while the welcome tour runs, until it's done, or once the viewer picks another event or day first.
_Avoid_: Event id, deep link

**Rail**:
The column of buttons down the right of the globe, at its top right in both views, on desktops and tablets: zoom in and out (left out on a touchscreen, which pinches to zoom), Home (back to the viewer's region, where a first visit opens), then, grouped together, Settings (how ScoreMap shows things, which leagues show, then Extra's entries), Feed (live or a day of Past events), and Top Events or My Leagues (one button cut corner to corner, a half for each, the one showing lit). On a phone, held either way, the rail is a single round Menu button that opens a list of Home, Settings, what shows (its Feed) and the Top Events or My Leagues choice; picking Settings or what shows opens it in place of the Menu (and Send feedback, at Settings' foot, in place of Settings), with a close button that closes both. Events are found in the events list, not on the rail.
_Avoid_: quick settings, toolbar, hamburger

**Settings**:
The rail's panel of the viewer's settings, in three sections. Display: how ScoreMap shows things: whether upcoming and recently finished events show (on unless switched off; off, only Live events show), whether hot events show their indicator, the globe as its Plain map or as satellite imagery (ADR-0022), the card count, and card placement priority. ScoreMap picks the colors (see Event color), so there's nothing to pick there. Leagues: the leagues to pick for My Leagues (to pick even while Top Events shows), each sport's chips lit in its color. Extra: what's rarely needed (Orbit, Install app, Welcome tour, Send feedback), at its foot, on a phone too.
_Avoid_: Display Settings, Leagues panel, preferences

**Feed**:
The rail's button and its menu for what the globe shows: live (the running game board) or a day of Past events. Its icon says what shows: broadcast waves round Live's blinking red dot while live, a clock turning back while a day of Past events shows. On a phone its Menu entry names what shows instead ("Live" or the day). Not ESPN's feed, the data ScoreMap reads (see `docs/espn-data.md`).
_Avoid_: Past events (for the button), history

**Split view**:
The globe and the events list together: side by side on a wide screen, the list a column at the right, and stacked on a phone, the globe on top. The globe shows pins, and score cards only for pinned events. On screen it's List view, as the list is what it adds (in code and docs it's split view); the view button, Show Globe view, goes to globe view.
_Avoid_: half view

**Globe view**:
The globe alone, across the whole screen, with score cards as the card count and card layout allow, pinned events first. A first visit opens in it; later visits open in the view last used, saved on the device. The view button, Show List view, goes to split view, the list where it was left. The welcome tour always shows in it.
_Avoid_: Map view, full screen, expanded view

**Events list**:
In split view, every event on the globe, under the same Leagues and settings as the globe, as list cards: Pinned first, then Live, Upcoming and Final (headed Recently finished on the running game board), each section's title collapsing it for the visit. Its head has a search, which narrows it to the events whose teams, entrants, league, sport, venue or note have every word searched for, for the visit ("basketball" for one sport). Which leagues show is Settings' alone, for the globe and the list together.
_Avoid_: Games list, Events popover, feed (the rail's Feed), schedule

**List card**:
An event in the events list: its league, its clock (or its start time, or Final), each side's logo, name and score (a field's top three, a fight card's bout on now, as its score card has them), the losing side faded once Final, a Live football or baseball game's situation in one line, and a foot with its venue's city, its TV networks, a Details link to its page on ESPN and its pin button. Selecting it turns the globe to the event, at the zoom it has (zooming in only as far as its pin shows apart, if it's in a card cluster), and opens its event panel.
_Avoid_: Row, tile, event card

**Orbit**:
A hands-free view that fits the whole globe on screen and moves between regions with events, holding each view so its score cards can be read. The viewer starts and stops it from Extra in Settings on the rail or stops it by taking control of the globe or opening an event.

**Welcome tour**:
What a first visit shows once ScoreMap is ready, in six steps: Welcome (what ScoreMap is, and what to see first: Top Events, My Leagues or Everything; My Leagues opens the same leagues to pick, conferences included, as Settings on the rail, applied only with "Show these"), Your controls (how to move and zoom the globe, worded for a touchscreen or a mouse, then each button on the rail with the rail lit and the step right beside it on desktops and tablets, or on a phone opening the Menu list, lighting it and explaining each entry, then closing it when the viewer moves on), Click a score card (with an arrow to the Ravens v Steelers card, and no Done: pressing the card moves on), then, once that card is pressed and its event's panel opens, the event panel's two steps, each lighting a part of the panel (dimming the rest of it with the globe), with no arrow, the panel usable throughout, but for its tabs until Event details: The event panel (its teams and scores: ScoreMap is live, scores changing there and on the event's card as it happens, with no need to refresh), Event details (right above the tabs and their open content, which it lights while the viewer tries them before continuing with Next). All set ends the tour with Done. The event panel and All set sit in the middle of the screen on a desktop, or right above that panel on a phone or where the middle would run into it. The rail can't be used under it, but for Settings on desktops and tablets (only its Extra: Send feedback, Install app and Welcome tour, which starts the tour again from Welcome), shown throughout (at the rail's top on Welcome before the rest of the rail comes in), or Menu on a phone, shown from Welcome on with its full list visible and only Settings usable (the rest grayed out), its Extra alone in reach as on desktops and tablets. A step's buttons (Back, Show these, Next, Done) sit in its action button panel, a slim band across the foot of the step's panel, with Skip tour at its start on Welcome. The Demo Mode label doesn't show while it does, in a demo too: the tour itself says its events are there to show ScoreMap off. The globe starts empty and shows Tour events once the viewer makes a choice. Every step's panel keeps left of the rail, but for Welcome's, in the middle of the screen while the rail is out of sight. Closing it, by its panel's ×, Skip tour or Escape, finishes it as Done does; until it's finished or closed, it carries on where it was left, but for the event panel’s steps, which a reload takes back to Click a score card (the panel they light isn't open then), and All set, which a reload finishes, straight into the live events. Once finished it comes back only when the viewer asks for it, from Extra in Settings on the rail ("Welcome tour"); a demo doesn't show it unless asked, even on a first visit.
_Avoid_: Onboarding, tutorial, walkthrough, intro, first-visit tour

**Tour events**:
Simulated Live events between real teams at real venues, the same six every time (Ravens v Steelers among them, the one Click a score card points at, with ESPN and StreamEast links to their home pages), shown once the viewer makes a choice on Welcome, whatever it is. Their scores or event progress change until the tour ends: one event has a play every 2 seconds, the event whose panel is open every other one, so its panel and card are seen to change, and its event details are made up again with each.
_Avoid_: Sample events, dummy events, onboarding events, example events

**Event details**:
The content opened by the tabs at the foot of the event panel. A football, basketball, hockey, baseball, soccer or rugby event of two sides has ESPN's game-page tabs, trimmed: Gamecast (the score by period, with hockey's shots on goal, baseball's last play and its batter and pitcher, hockey's goalies and Scoring Summary, football's current drive, the Game Leaders, soccer's timeline; before the start, the Matchup Predictor), Box Score, Play-by-Play (football's drives, basketball's and hockey's periods, baseball's half-innings), Team Stats, soccer's Player Stats and Commentary, and rugby's Summary, Match Stats, Player Stats, Lineups and Table; before the start, only Gamecast (and rugby's Lineups and Table) and Watch. Any other event has the Score tab (tennis's sets), scoring plays, player stats and Watch. A scenario’s, a demo’s and the tour’s events have theirs made up.

**Situation**:
Where play stands in a Live event right now: in football the down and distance, in baseball the count, outs and runners (and the batter and pitcher, on Gamecast), the side in possession where its sport has one (see Possession), and in every sport the feed covers the last play (shown only on baseball's Gamecast). A Detailed score card shows it too (see Score card).

**Possession**:
The side of a Live event on the attack right now, marked by a dot after its name on its score card, list card and event panel: in football the team with the ball, in baseball and cricket the batting side, in tennis the server. It lasts through a break the ball carries over, as at the end of football's 1st and 3rd quarters; there's none at halftime, between halves of an inning or in cricket's innings break. ESPN's feed gives none for basketball, and the other sports have none.
_Avoid_: Ball, offense (in code, docs and UI copy)
_Avoid_: Event state, status (an event's status is Upcoming, Live or Final)

**Key events**:
Soccer's goals and cards, or rugby's tries, conversions, penalty and drop goals and cards, in the order they came, each with its team, player and minute.
_Avoid_: Incidents, timeline

**Pulse**:
The short animation a pin, score card or cluster plays to draw the eye to a change in an event: when its score changes (for a field, when the lead changes hands; for a fight card, when a bout finishes), and when it starts, the same pulse for both; an event finishing plays none, but celebrates (see Celebration). It changes nothing about what's shown. Changes that came while ScoreMap was asleep or cut off don't pulse when it catches up. In basketball, a score change pulses only while the event is hot. With the device's reduce motion setting on, a pulse fades in place without moving.
_Avoid_: Blip, alert, notification, highlight (the selected pin is highlighted), flash

**Celebration**:
What an event finishing plays while ScoreMap is watching it: confetti in its teams' colors over its score card, where it has one on screen, and, when its event panel is open, a fireworks show inside the panel, after which the panel closes itself and the event leaves the globe with it, there and then rather than when its pin's time is up (see Final). Like a pulse, it doesn't play for an event that finished while ScoreMap was asleep or cut off. With the device's reduce motion setting on, nothing plays, but the panel still closes itself. How it looks is in `docs/style-guide.md`.
_Avoid_: Party, confetti (for the whole), animation

**Hot event**:
A Live event coming down to the wire: the trailing side is one score from tying or taking the lead, and little is left to play. In football, the last 4 minutes of the 4th quarter or any time in overtime, within 8 points. In hockey, the last 5 minutes of the 3rd period within 1 goal, or any time in overtime or a shootout. In soccer, from the 85th minute within 1 goal, from the 115th minute of extra time within 1 goal, or any time in a penalty shootout. In rugby, from the 75th minute, or any time in extra time, within a converted try (7 points). In baseball, from the last inning of regulation on (the 9th, or the 7th in college softball), while the tying run is on base or at the plate. In cricket, the last 2 overs of a limited-overs chase, while the chasing side needs no more than 2 runs a ball and has wickets left. In golf, the final round once the leader has played 9 holes, leading by no more than 1 shot. In UFC, a fight card's main event in its last scheduled round. A race is never hot. In basketball, the last 5 minutes of the last period of regulation or any time in overtime, within 5 points (borrowed from the NBA's clutch-time stat). A hot event shows its indicator, a holographic rainbow sheen like a foil trading card, on its score card, small pin and clusters, unless the viewer switched it off in Display Settings ("Hot event indicator").
_Avoid_: Close event, thriller, clutch time (basketball's hot rule, not a status of its own), top event (ESPN's pick, not ScoreMap's)

**Venue**:
The stadium, arena, track or course where an event is physically played, with its city and country. Not necessarily the home team's city.
_Avoid_: Stadium, arena, location, home city

**Feedback**:
A note a viewer writes and sends from ScoreMap, from Send feedback in Settings' Extra on the rail, posted publicly to the project's issues for the owner to sort through, with what the viewer was looking at (such as the open event).
_Avoid_: Bug report (it may be anything), comment, support request

**Viewer**:
A person using ScoreMap in a browser.
_Avoid_: User, visitor (in code, docs and UI copy)

**City label**:
A city's name on the globe, right of a small dot where the city is, from the city list included with the app, or, for an event with no listed city near, its venue's town. It never moves from that spot. A Big city's or an event's city's label is always drawn, unless a more populous city's label is in its spot. See `docs/city-labels.md`.
_Avoid_: Place name (which also covers states and countries), city name tag

**Big city**:
A city in the city list with a metro population of at least 4 million, or one on the Big list. It always gets a city label, unless a more populous city's label is in its spot.
_Avoid_: Major city, large city

**Small city**:
Any other city in the city list. It gets a city label only when an event near it needs one.
_Avoid_: Minor city, town

### Loading

**Loading screen**:
What ScoreMap shows when it first opens: a little flying rocket on the theme's background, hiding the globe as it draws, and a message saying it's loading, or what's holding it up if it's slow, or an error with a Try again action if the globe cannot start or the map fails to load. Nothing else shows until it's ready: then the globe, with its score cards and place names, the rail and the welcome tour come in together as it fades away.
_Avoid_: Spinner, splash, overlay, veil

**Ready**:
The moment, once each time ScoreMap is opened, that the first events are on the globe and everything has stopped moving: pins, score cards, trails and place names. The loading screen goes then, and doesn't come back.
_Avoid_: Loaded, settled, done

**Asleep**:
ScoreMap once its page has been hidden (its window minimized, another tab in front, or the screen locked) for longer than the idle timeout. It stops getting events, so with nobody else watching nothing is fetched, and a demo starts over. It wakes when the page is shown again: the globe is dimmed with a note until the current events arrive.
_Avoid_: Paused (that's a speed), idle, standby, timed out

**Idle timeout**:
How long ScoreMap's page can be hidden before ScoreMap falls asleep.
_Avoid_: Pause time, session timeout

### Look

**Theme**:
The whole of how ScoreMap looks, the globe included, held as static design tokens (ADR-0038): CSS custom properties (`web/src/theme/tokens.css`) for the page and DOM surfaces, and a typed TypeScript config (`web/src/theme/tokens.ts`) for MapLibre, Canvas and layout values, reading any shared tokens from `tokens.css`. ScoreMap has one dark look, built in.
_Avoid_: Skin, style (the globe's map style is MapLibre's), card style

**Palette**:
The theme's main colors by role: primary, secondary, error, warning, each event status (`live`, `upcoming`, `final`), each sport (`palette.sports`), the background, text, the divider and hover. The rest of how a status looks is each part's own: a pin's, a cluster's, a score card's.
_Avoid_: Color scheme, swatches

**Event color**:
The color an event shows in on its pin, score card, trail and pulses, on its list card and in the event panel: the theme's color for its sport, the same whatever its league or status (ADR-0037). A sport the theme has no color for takes the theme's accent, as does a cluster of events of different sports.
_Avoid_: Status color (for an event's color), team color

**Type style**:
One of the theme's kinds of text (`body2`, `button`, `caption`…): a weight, a size and a letter spacing, in the theme's one font family. Each kind of text on the page uses its CSS custom properties, and text on the globe reads the same sizes from `tokens.css`.
_Avoid_: Variant, text size, font role

**Glass**:
What a score card is made of: a pane the globe shows through, tinted with the card's fill, its edges catching the light (ADR-0018); the rail's button groups use the same unblurred glass, and on a desktop the score block of a field's or fight card's event panel is glass too, blurring the globe, as are Feed, the phone Menu and the scenario controls, menus that grow out of their buttons. Every other surface over the globe (the rest of the event panel, the rail's other panels, tooltips) is solid (ADR-0023).
_Avoid_: Background, see-through fill

**Frost**:
How frosted a component's glass is, from 0, clear glass the globe shows sharply through, to 1, opaque frosted glass the globe can't be seen through. A theme setting of each component that's glass.
_Avoid_: Transparency, opacity (for glass), blur

### Event status

ScoreMap is mostly about events happening now (ADR-0021): an event gets a pin from shortly before it starts until shortly after it finishes, and not at all while Disrupted, but for fill-in events on a quiet globe (ADR-0029). A day's Final events can be seen again in Past events.

**Upcoming**:
An event that hasn't started yet. One starting within 30 minutes is on now, so it gets a pin; one further off gets a pin only as a fill-in event.
_Avoid_: Scheduled, pre-event

**Fill-in event**:
An Upcoming event more than 30 minutes from its start, shown because fewer than 12 events the viewer's settings show are on now across the globe: the soonest-starting fill in, to make 12, each starting within 6 hours and on the viewer's own day. None shows with "Only show live events" on, which hides every Upcoming event.
_Avoid_: Upcoming card, filler, placeholder

**Live**:
An event that has started and not yet finished, including breaks such as halftime, intermissions or a golf tournament's nights between rounds, and delays such as a rain delay.
_Avoid_: In progress, active, ongoing

**Disrupted**:
An event that was postponed, suspended or canceled, so it won't be played or finished as scheduled. It isn't shown: no pin, and not in the events list. A bout on a fight card that won't be fought is Disrupted too, its line reading "Called off", and its fight card still shows.
_Avoid_: Called off, halted, inactive

**Final**:
An event that has finished, with its final score. On the running game board it keeps its pin for 5 minutes after it finishes, but an event whose event panel closed itself after its celebration leaves the globe at once, in that browser; after that it's seen only in Past events.
_Avoid_: Finished, completed, over, ended

**Past events**:
The globe showing the Final events of one day the viewer picks, today or earlier, in place of the running game board, until they go back to live. A day is the viewer's own: an event belongs to the day it started on in their time zone. Today's past events are its events Final so far, joined by each as it finishes; its Live and Upcoming ones stay on the running game board. The viewer picks them from the rail's Feed (on a phone, the Menu's entry naming what shows: "Live" or the day). Each has Live now, today and the six days before it, and any earlier day from a calendar. While a day shows, the Feed button is lit with Past events' icon, the phone Menu's entry names the day (it reads "Live" otherwise), and the phone Menu button has a dot; nothing over the globe says so. They show only the leagues and conferences the viewer shows live, and an event's panel is as it is for any event. In a scenario or a demo, today's are its events Final since it started, and earlier days have none.
Live is an event status too, so "live" for the running game board appears only in the phone Menu's entry and among the Feed's choices ("Live", "Live now"); anywhere else it's the running game board.
_Avoid_: Results, history, archive, finished events

### Local runs

**Scenario**:
A named set of made-up events between real teams of their league at real venues, and how they change over time, shown in place of real events when ScoreMap runs locally, or in a demo.
_Avoid_: Dummy data, fake data, simulation, demo (a demo shows one scenario; it isn't one)

**Demo**:
ScoreMap showing the worldwide scenario in place of real events, for anyone who opens it with `?demo` in its link, on the live site or locally. Everyone in a demo watches the same events, playing at Normal speed, from the scenario's start for whoever opens the first one. There are no scenario controls, a label says the events are made up, the viewer's saved settings are left alone, and feedback sent from it says it came from a demo.
_Avoid_: Demo mode, showcase, preview

**Scenario clock**:
The time a scenario's events are on. It reads noon Eastern on 4 August 2026 when the scenario starts (or is reset), then runs at the scenario's speed, so a scheduled change comes at the same reading every time. Real events are on the real time.
_Avoid_: Event clock (the clock within an event, such as 67'), fake time, virtual time

**Play**:
A scenario's events playing like real events, at random: Live events score and finish, Upcoming events start, and new events take the place of old ones. A scenario has play or a timeline, not both; with neither, its events stand still.
_Avoid_: Simulation, random play, live play

**Timeline**:
A scenario's written changes to its events at set times on the scenario clock, starting again from the beginning when it ends.
_Avoid_: Schedule, events

**Speed**:
How fast the scenario clock runs, by name: Paused (it stands still), Normal (real time), Fast (2×) or Faster (8×). One speed applies to whichever scenario is running.
_Avoid_: Pace, play speed, playback rate
