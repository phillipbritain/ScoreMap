# ESPN data

What ESPN's unofficial API (ADR-0001) gives for an event, what ScoreMap reads from it, and what's there to add later. The ESPN feed adapter in `server/src/ScoreMap.Server/GameFeed/` reads these responses; how often the server asks is in [configuration.md](configuration.md#polling).

The field names below are ESPN's, under `https://site.api.espn.com/apis/site/v2/sports/{sport}/{league}/`. Some fields only show up in some sports or states. This list was checked against live responses in October 2026, and ESPN changes them without notice.

## Requests the server makes

| Request | When | Size |
| --- | --- | --- |
| `scoreboard?dates=YYYYMMDD&limit=500` | Every poll of a league, for yesterday and today (and near midnight, tomorrow) | Tens of KB per day |
| `scoreboard?dates=YYYYMMDD&limit=500`, on demand | When a viewer picks a day of Past events (ADR-0034): every league, for each Eastern day the viewer's day touches (one, or two), kept 12 hours for a day before yesterday and 5 minutes for yesterday and today | Tens of KB per day |
| `summary?event={id}` | When a viewer opens Event details | About 5–500 KB; basketball and hockey list every play |
| `teams/{id}` | Once per home team, only for a game with no venue (for its city) | Small |

Summary lookups run separately from polling and live score delivery. Viewers share a lookup for the same game, with at most four requests in flight across leagues and a 20-second cache, or 12 hours for a Final event that started more than two days ago, whose summary won't change. The browser refreshes an open Live game’s details every 20 seconds. The simulated games in scenarios, demos and the welcome tour have no ESPN summary: the server makes up their details from the game instead (`ScenarioEventDetails`), and the tour sends its game, as it exists only in the browser.

## What ScoreMap reads

From the **scoreboard**, for each game: its id, start, status (`status.type`), clock, period, the period's phase, its venue's name, city, state and country, and its notes' headlines (`competitions[].notes`). Its TV networks, for its list card, are the `names` in the first competition's `broadcasts`: the `national` market's, else every market's, each once, joined ("ESPN, ABC"); none when it lists none. The event's page on ESPN's website, for the event panel, is from its `links`: of the https links to an ESPN site whose `rel` includes `desktop`, the first marked `summary`, else `gamecast`, `live` or `boxscore`, in that order. Tennis events list none, and NASCAR's and IndyCar's only a `tickets` link off ESPN, so those games have no page. For each team: abbreviation, name (`displayName`, and its parts `location` and `name`, "Houston" and "Texans"), logo (`logoDark`, the one drawn for a dark background, where it isn't empty: the US leagues give it, soccer, cricket and rugby don't; else `logo`), score (cricket's score text as its innings), its overall record (`records`, type `total`; in rugby that's the side's form, "LWWWW", which isn't read) and its poll ranking (`curatedRank.current`, 1–25; ESPN puts unranked teams at 99). Also a Live game's `situation` (`lastPlay.text`, `downDistanceText`, `possession`, `balls`, `strikes`, `outs`, `onFirst`, `onSecond`, `onThird`, and baseball's `batter` and `pitcher`: each one's `athlete` `id`, `displayName`, `shortName`, `position`, `headshot` and `team.id`, and their game so far, `summary`, "0.0 IP, 0 ER, 0 H, 0 BB"). For the batter, the core API's `seasons/{year}/types/{type}/athletes/{id}/statistics` (the event's `season`, so in the postseason the postseason's) gives their season's `batting` `AVG`, `HR` and `RBI`, asked for once per batter every 30 minutes. Gamecast finds each player's game in the box score by `shortName`: the batter's `H`, `AB` and `AVG` (to date, today's at-bats included), the pitcher's `PC-ST`, `IP`, `K` and `ERA`, and soccer's goals and cards (`competitions[].details`, the scorer from `athletesInvolved`). Cricket's situation is empty: its side in possession, the batting side, is the team whose `linescores` mark the innings under way (`isCurrent` 1) as `isBatting`, none during the innings break. Rugby's details name each by `type.text` instead ("try", "conversion", "penalty goal", "drop goal", "yellow card", and "player substituted" and "substitute on", which aren't read).

In **tennis** (`tennis/atp`, `tennis/wta`) each event is a tournament, its matches the competitions under its `groupings`. Only main-draw singles matches are read: groupings `mens-singles` and `womens-singles`, leaving out rounds whose `round.displayName` starts "Qualifying" and matches with a side still "TBD". Each is a ScoreMap event with the competition's id (Top Events list it as `competitionId`). For each player: `athlete.shortName`, `displayName` and `flag.href`; each set's games from `linescores` (`value`, `tiebreak`, and `winner` for a set won); and `winner` for who advanced after a retirement (`STATUS_RETIRED`) or walkover (`STATUS_WALKOVER`); in a Live match, `possession` marks the player serving. The venue is the event's `name` (the tournament) in the competition's `venue.fullName` (its city, "Shanghai, China PR"), with `venue.court`, and the note is the tournament and `round.displayName` in shorthand ("QF", "R1"). `format.regulation.periods` isn't read: it says 5 even at best-of-3 tournaments. Each day's tennis scoreboard lists the whole of each tournament under way.

In **racing** (`racing/nascar-premier`, `racing/f1`, `racing/irl`) each ESPN event maps to one ScoreMap event, its race, among a field, with the event's id (ADR-0020). A NASCAR event has one competition, the race; an F1 weekend has five, FP1, FP2, FP3, Qual and Race (`type.abbreviation`), each with its own id, `date` and status, and only Race is read, so the game's start, status, lap and entrants are the race's (the event's own `status` isn't: it read Final during FP2). Its entrants are the competitors in their `order` (running position), each with `athlete.displayName`, `shortName` and `flag.href`; there are none before the race starts, and `statistics` is empty. `status.period` is the current lap; the race's total laps aren't given. The note is the event's `name` ("NASCAR Cup Series at Talladega", "Mexico City Grand Prix"). F1's venue is the event's `circuit` (`fullName`, `address.city` and `country`, `id`). NASCAR's scoreboard gives no venue, so the server asks the **core API** (`sports.core.api.espn.com/v2/sports/racing/leagues/nascar-premier/events/{id}`) once per race: its event lists `venues` as links (`$ref`, asked for over https), and the first gives the venue's `fullName`, `address` (`city`, `state`, `country`) and `id`. Every answer, no venue too, is saved (see [configuration.md](configuration.md)); a failed request is asked again on the next fetch. IndyCar's event has NASCAR's shape (the note is its `name`, "Grand Prix of Monterey"), but gives no venue anywhere: no `circuit`, and the core API event's `venues` is empty. So the server takes its track from the checked-in track list by that name (see [configuration.md](configuration.md#venues)), and leaves out a race missing from it. The scoreboard's `leagues[0].calendar` lists the season's races, each name as its `label`. NASCAR's scoreboard doesn't give a driver's car number either; the same core API event does, in `competitions[0].competitors[]` (`id`, the scoreboard competitor's, and `vehicle.number`), so once a race lists its field the server asks for it once per race while it runs, kept in memory (a failed request is asked again), so the browser can select each car's bundled badge (ADR-0031). The core API's per-driver `statistics` give F1's gaps to the leader (`behindTime`, `behindLaps`; NASCAR's only `behindLaps`), but only one driver a request, so ScoreMap doesn't read them.

In **MMA** (`mma/ufc`) each ESPN event maps to one ScoreMap event, its fight card, with the event's id (ADR-0020). Each competition is a bout, listed in the order they're fought, the main event last; the game lists them main event first. A bout has its own id, `type.abbreviation` (the weight class, "Lightweight", "W Flyweight"), `format.regulation.periods` (its scheduled rounds: 5 for the main event, 3 otherwise), `venue` (the same for every bout, and the game's venue) and status, whose `period` is the round and `displayClock` the time into it (once over, when it ended: "1:28"). Its two competitors are athletes in `order` 1 and 2, each with `athlete.displayName`, `shortName`, `flag.href`, `records` (the `total` one, "21-7-1") and `winner`. A bout's `date` is only the start of its part of the card (every prelim one time, every main-card bout another), so the card is Live from the first bout started until none is still to come or under way, then Final; the event's own status is read only to tell a card called off. How a bout was won is in its `details`, listed newest first: the newest whose `type.text` is "Unofficial Winner Kotko" (KO/TKO), "Unofficial Winner Submission" or "Unofficial Winner Decision"; ESPN may correct it, and gave one bout a Decision, then a Kotko. Checked against a Fight Night before it started (`ufc.json`) and once it was over (`ufc-final.json`); no card could be saved in progress, so a bout under way is taken to read as any ESPN game under way does (`state` "in").

In **golf** (`golf/pga`, and `golf/lpga` in the same shape) each ESPN event maps to one ScoreMap event, its tournament, with one competition whose id is the event's, Live for all four rounds (ADR-0020). Its entrants are the competitors in their `order`, each with `athlete.displayName`, `shortName` and `flag.href`, and `score` to par as text ("-12", "E", "+3"). `order` is unique even for ties (four golfers at -11 were ordered 2nd to 5th), so the server has golfers level on score share a position, shown "T2". `status.period` is the round, and `detail` reads "Round 2 - In Progress". There is no "thru": each competitor's `linescores` has one entry per round (`period`), itself holding a `linescores` entry per hole played, so the holes played this round are counted from it. What ESPN gives between rounds, or for a round suspended by weather, hasn't been seen yet: the server takes play to be between rounds once some golfers have finished the round and none is part-way through it, or, from round 2, before anyone has begun it. The note is the event's `name` ("VidantaWorld Mexico Open"). The scoreboard gives no venue; the core API's event (`sports.core.api.espn.com/v2/sports/golf/leagues/{league}/events/{id}`) lists its `courses`, and the first gives the venue's `name`, `address` (`city`, `country`) and `id`, saved as racing's are.

From the **summary**, ScoreMap reads the period scores from the competitors’ `linescores` and the score after each play in `scoringPlays`, or in `plays` marked `scoringPlay`. Football drives use the previous and current drive’s result, play count, yards, elapsed time and the field position text of its start and end, the drive under way last, and its `plays`: each one's `text`, `period` and `clock`, `start.downDistanceText` (none for a kickoff), `statYardage`, `scoringPlay` and `isTurnover`. Player stats use the columns and athlete rows from `boxscore.players`.

For the tabs of a football, basketball, hockey, baseball, soccer or rugby event (`GLOSSARY.md`, "Event details"; `EspnGameFeedProvider.Tabs.cs`):

- **Box Score**: `boxscore.players`, each group (`name`, or baseball's `type`) a table, its columns in ESPN's page's order and the team's `totals`; hockey's `skaters` group, which repeats the forwards and defense, is skipped. Basketball's one group splits into its `starter`s and bench, with `didNotPlay` and `reason` for a player who didn't play. Each athlete's `position.abbreviation` follows their name. Soccer's and rugby's Player Stats come from `rosters` instead: each player's `stats` by `abbreviation`, soccer's in goalkeepers and outfield players who started or came on.
- **Game Leaders**: `leaders`, each team's categories and their first leader's `athlete` (`shortName`, `position`, `headshot.href` on `a.espncdn.com/i/headshots/`), `mainStat` and `summary`. Hockey's are goals, assists and points in the NHL, none in college hockey.
- **Hockey's goalies and goals** (Gamecast): each side's goalie in net is the one of its `goalies` box score lines whose `athlete.id` is in `onIce` (each team's `teamId` and the `athleteid`s of its `entries`), else its last goalie with a line, with their `SV`, `SA` and `SV%`; each scoring play's `participants` give its scorer (`type` `scorer`, with `ytdGoals`) and those who assisted (`assister`, with `ytdAssists`), each with `athlete.displayName` and `headshot.href`. ESPN doesn't mark a goal as on the power play or short-handed. Shots on goal are Team Stats' Shots. ScoreMap ranks no players itself, so shows no three stars: ESPN's aren't in the summary.
- **Team Stats**: `boxscore.teams[].statistics`, each stat's `label` (else `displayName`) and `displayValue`; rugby's are in groups with their `stats`, its shares (possession, territory) as fractions shown as percentages, as are soccer's `pct` stats; soccer's possession gets its "%". Football's breakdowns ("Passing" under "1st Downs") are indented.
- **Play-by-Play**: football's drives, as above. Basketball's and hockey's `plays`, a period each by `period.number`, each play's `clock`, `text`, `team.id`, scores and `scoringPlay`; hockey's penalties are those with a `type.penaltyType` and its shots those whose `type.text` is a shot, a miss, a block or a goal (`shootingPlay` marks hits too). Baseball's `plays`, a half-inning each by `period.type` (Top, Bottom) and `period.number`: its `play-result` plays (and those with `summaryType` N and text), and its pitcher from the first `start-batterpitcher` play ("X pitches to Y").
- **Commentary**: soccer's `commentary`, each line's `time.displayValue` and `text`, its kind from `play.type.text` (goals, cards, substitutions, penalties). ESPN gives rugby none.
- **Lineups**: rugby's `rosters`, by `jersey`, 1 to 15 starting.
- **Matchup Predictor**: `predictor`'s `homeTeam` and `awayTeam` `gameProjection`, before the start.
- **Table**: rugby's `standings`, `groups[].standings.entries` (or `children[]`'s), each entry's `team` (a name or an object) and its stats by `abbreviation`. Videos open the ESPN page from `videos[].links.web`, and the TV dialog lists broadcast networks from the summary’s broadcast entries. Soccer and rugby can show scoring from the scoreboard’s key events. ESPN’s tournament IDs and tennis match IDs differ, so tennis sets continue to come from the scoreboard.

## Available but not read

### On the scoreboard (no extra request)

Per team (`competitions[].competitors[]`):

- `linescores`: points in each period (quarters, halves, innings, periods).
- `statistics`: team totals for the game. Basketball has rebounds, assists, field goals, free throws and threes; soccer has shots, shots on goal, possession, fouls, corners and so on; football has none on the scoreboard.
- `leaders`: the team's top performers (MLB, per team).
- `records` beyond the total: home and road records, and in college a conference record (`vsconf`).
- `form`: soccer's last five results, newest last ("LDWLD").
- `winner`: true for the winner of a finished game.
- MLB: `hits`, `errors`, and `probables`, the probable starting pitchers before a game.

Per game (`competitions[]`):

- `leaders`: the game's top performers by stat, e.g. points "38, S. Gilgeous-Alexander", or passing "28/35, 273 YDS, 1 TD, J. Allen".
- `headlines`: after a game, a recap headline and description ("Recap": "Josh Allen carries Bills to 27-24 win…").
- `highlights`: video clips, where ESPN has them.
- `series`: a playoff series' standing ("SEA wins series 3-2", with each side's wins), or a two-legged soccer tie's aggregate score.
- `neutralSite`, `conferenceCompetition`, and the venue's `indoor`.
- `attendance`: the crowd count, which ScoreMap does not read.
- `geoBroadcasts`: the channels showing the game, each with its country, radio and streaming among them (ScoreMap reads `broadcasts` instead, above).
- `odds`: betting data, which ScoreMap does not read, including `details`, `overUnder`, `provider.name`, `moneyline`, `spread`, `homeTeamOdds` and `awayTeamOdds` (favorite or underdog, and whether at the open). ESPN drops the odds once a game is over.
- `situation` beyond what ScoreMap reads, only while a game is under way: every sport's `lastPlay`, its type, the players in it and (basketball) each team's chance of winning. Football also gives `isRedZone`, `awayTimeouts` and `homeTimeouts`. [Archived live football scoreboard](https://github.com/dmvanblaircom/Project-LND/blob/89d5e7689cbf8df2721c1ff111d642e8c4bb69b8/tools/fixtures/espn-scoreboard-sep26-live.json)
- `altGameNote`, `wasSuspended`, `format` (the regulation periods).

### In the summary

- `winprobability`: each team's chance of winning after every play (basketball: about 470 entries a game).
- Shot coordinates in basketball play-by-play.
- `gameInfo`: the attendance, the officials, the venue (with its photos, and whether it's grass), and the weather at outdoor football games. ScoreMap does not read these fields.
- `standings` outside rugby: the league's or division's standings.
- `injuries`: each team's injury report.
- `seasonseries`: how the two teams' games this season have gone.
- `news` and `article`: ESPN’s written coverage of the game.
- `pickcenter`, `againstTheSpread`, `odds`: betting data from several bookmakers, which ScoreMap does not read.

Soccer’s summary also has its formations, and cricket’s has scorecards.

### Not offered

ESPN gives no venue coordinates or end times (see ADR-0005). The cricket scoreboard is the only one that has a venue's `capacity`, which ScoreMap doesn't read, as with attendance and odds.

### NCAA men's hockey

`hockey/mens-college-hockey` uses the default scoreboard: on 31 October 2026 it
listed 25 games across Division I; `groups=50` returned none. Its periods and
clock use the hockey rules, including tied finals recorded as `Final/OT` in period 4.
Most summaries have no plays, so those games have an empty Scoring tab. The 2026 championship
(game 401862341) has goal plays marked `scoringPlay`, although its play list is incomplete.
Scenario teams come from teams appearing in the current year's scoreboard, because
the teams endpoint also lists defunct and lower-division teams as active.
