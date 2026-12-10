using System.Globalization;
using ScoreMap.Server.GameFeed;
using ScoreMap.Server.Games;
using static ScoreMap.Server.Sports.Shared.ScenarioFabrication;

namespace ScoreMap.Server.Scenarios;

/// <summary>
/// A made-up game's parts for the event panel's tabs in football, basketball, hockey, baseball, soccer and rugby
/// (see <see cref="GameDetails"/>), made up as the rest of its details are: picked by its id, growing as it goes
/// on, from its own scores, key events and players' stats, so a leader is the player with the most in the box
/// score and a play's running score ends at the game's.
/// </summary>
public static partial class ScenarioGameDetails
{
    private static GameDetails WithTabs(GameDetails details, League league, ProviderGame game, ProviderSides sides, double progress,
        int periods, List<ScoredPlay> scored)
    {
        if (league.Sport is not (Sport.Football or Sport.Basketball or Sport.Hockey or Sport.Baseball or Sport.Soccer or Sport.Rugby))
            return details;
        var stats = details.Stats;
        return details with
        {
            Leaders = Leaders(league.Sport, stats, sides),
            Goalies = league.Sport == Sport.Hockey ? Goalies(stats, sides) : [],
            TeamStats = SideStats(league.Sport, game, progress),
            PlayGroups = league.Sport switch
            {
                Sport.Basketball or Sport.Hockey => PeriodPlays(league, game, sides, periods, scored),
                Sport.Baseball => HalfInnings(league, game, sides, periods, scored),
                _ => [],
            },
            Commentary = league.Sport == Sport.Soccer ? Commentary(league, game, sides, scored) : [],
            Lineups = league.Sport == Sport.Rugby ? [Lineup(league, sides.Away), Lineup(league, sides.Home)] : [],
            Standings = league.Sport == Sport.Rugby ? [Table(league, game, sides)] : [],
        };
    }

    /// <summary>The tab parts known before play begins: the Matchup Predictor, and rugby's lineups and table.</summary>
    private static GameDetails WithBeforeStartTabs(GameDetails details, League league, ProviderGame game)
    {
        if (game.Contest is not ProviderSides sides)
            return details;
        return details with
        {
            Predictor = Predictor(league, game),
            Lineups = league.Sport == Sport.Rugby ? [Lineup(league, sides.Away), Lineup(league, sides.Home)] : [],
            Standings = league.Sport == Sport.Rugby ? [Table(league, game, sides)] : [],
        };
    }

    /// <summary>Each side's chance of winning, for a game of the six sports with their own tabs not yet started.</summary>
    private static GamePredictor? Predictor(League league, ProviderGame game)
    {
        if (game.Contest is not ProviderSides || league.Sport is not (Sport.Football or Sport.Basketball or Sport.Hockey
            or Sport.Baseball or Sport.Soccer or Sport.Rugby))
            return null;
        var away = Math.Round(25 + Seeded(game.Id, "predictor").NextDouble() * 50, 1);
        return new GamePredictor(away, Math.Round(100 - away, 1));
    }

    /* ───────── Game Leaders, from the box score ───────── */

    private sealed record LeaderCategory(string Name, string? Section, string Column, params string[] Summary);

    private static LeaderCategory[] LeaderCategories(Sport sport) => sport switch
    {
        Sport.Football =>
        [
            new("Passing Yards", "Passing", "YDS", "C/ATT", "TD", "INT"),
            new("Rushing Yards", "Rushing", "YDS", "CAR", "TD"),
            new("Receiving Yards", "Receiving", "YDS", "REC", "TD"),
        ],
        Sport.Basketball => [new("Points", null, "PTS", "FG", "FT"), new("Rebounds", null, "REB"), new("Assists", null, "AST")],
        // ESPN's NHL leaders are goals, assists and points; a scenario's box score has no points column, so it leads in the first two.
        Sport.Hockey => [new("Goals", null, "G", "S"), new("Assists", null, "A")],
        Sport.Soccer => [new("Total Shots", "Outfield Players", "SHOT", "SOG"), new("Fouls Committed", "Outfield Players", "FC")],
        _ => [],
    };

    private static List<GameLeaderCategory> Leaders(Sport sport, IReadOnlyList<GameStatTeam> stats, ProviderSides sides)
    {
        GameLeader? Leader(ProviderTeam team, LeaderCategory category)
        {
            var rows = stats.FirstOrDefault(each => each.Team == team.Abbreviation)?.Sections
                .Where(section => category.Section is null || section.Name == category.Section)
                .SelectMany(section => section.Players.Select(player => (Player: player, section.Columns))) ?? [];
            var best = rows.Where(row => row.Columns.Contains(category.Column))
                .Select(row => (row.Player, row.Columns, Value: Number(row.Player.Values[row.Columns.IndexOf(category.Column)])))
                .Where(row => row.Value > 0).OrderByDescending(row => row.Value).FirstOrDefault();
            if (best.Player is null)
                return null;
            var summary = category.Summary.Where(best.Columns.Contains)
                .Select(column => $"{best.Player.Values[best.Columns.IndexOf(column)]} {column}").ToList();
            return new GameLeader(ShortName(best.Player.Name), best.Player.Position, null,
                best.Player.Values[best.Columns.IndexOf(category.Column)], category.Column, summary.Count > 0 ? string.Join(", ", summary) : null);
        }
        return LeaderCategories(sport).Select(category => new GameLeaderCategory(category.Name, Leader(sides.Away, category), Leader(sides.Home, category)))
            .Where(category => category.Away is not null || category.Home is not null).ToList();
    }

    private static int IndexOf(this IReadOnlyList<string> list, string value) => list.ToList().IndexOf(value);

    private static int Number(string value) =>
        int.TryParse(value.Split('-', '/')[0], CultureInfo.InvariantCulture, out var number) ? number : 0;

    /// <summary>A name as a leader's is written ("C. Okafor").</summary>
    private static string ShortName(string name) => name.Split(' ') is [var first, .. var rest] && rest.Length > 0
        ? $"{first[0]}. {string.Join(' ', rest)}" : name;

    /// <summary>Each side's goalie, the one in its box score, away first.</summary>
    private static List<GameGoalie> Goalies(IReadOnlyList<GameStatTeam> stats, ProviderSides sides) =>
        new[] { sides.Away, sides.Home }.Select(team => stats.FirstOrDefault(each => each.Team == team.Abbreviation)?.Sections
                .FirstOrDefault(section => section.Name == "Goalies") is { Players: [var goalie, ..] } section
                ? new GameGoalie(team.Abbreviation, goalie.Name, null, Value(section, goalie, "SV"), Value(section, goalie, "SA"), Value(section, goalie, "SV%"))
                : null)
            .OfType<GameGoalie>().ToList();

    private static string? Value(GameStatSection section, GameStatPlayer player, string column) =>
        section.Columns.IndexOf(column) is >= 0 and var at ? player.Values[at] : null;

    /* ───────── Team Stats ───────── */

    private enum StatShape { Count, Made, Percent, Share, Time }

    private sealed record SideStat(string Label, double Min, double Max, StatShape Shape = StatShape.Count, bool Indent = false, string? Group = null);

    private static SideStat[] SideStatList(Sport sport) => sport switch
    {
        Sport.Football =>
        [
            new("1st Downs", 12, 26), new("Passing 1st downs", 6, 14, Indent: true), new("Rushing 1st downs", 3, 10, Indent: true),
            new("3rd down efficiency", 9, 15, StatShape.Made), new("Total Yards", 220, 480), new("Passing", 150, 330),
            new("Comp/Att", 18, 40, StatShape.Made, Indent: true), new("Rushing", 60, 180), new("Rushing Attempts", 18, 35, Indent: true),
            new("Turnovers", 0, 3), new("Possession", 0, 0, StatShape.Time),
        ],
        Sport.Basketball =>
        [
            new("FG", 60, 90, StatShape.Made), new("Field Goal %", 38, 55, StatShape.Percent), new("3PT", 20, 40, StatShape.Made),
            new("Three Point %", 28, 42, StatShape.Percent), new("FT", 12, 28, StatShape.Made), new("Free Throw %", 65, 88, StatShape.Percent),
            new("Rebounds", 30, 52), new("Assists", 15, 30), new("Steals", 4, 12), new("Blocks", 2, 8), new("Turnovers", 8, 18), new("Fouls", 14, 24),
        ],
        Sport.Hockey =>
        [
            new("Shots", 18, 40), new("Hits", 12, 35), new("Blocked Shots", 8, 22), new("Power Play Goals", 0, 2.4),
            new("Power Play Opportunities", 1, 5), new("Faceoffs Won", 20, 35), new("Penalty Minutes", 2, 14), new("Takeaways", 3, 10), new("Giveaways", 5, 15),
        ],
        Sport.Soccer =>
        [
            new("Possession", 38, 62, StatShape.Share), new("SHOTS", 5, 20), new("ON GOAL", 1, 8), new("Corner Kicks", 1, 9), new("Fouls", 6, 16),
            new("Yellow Cards", 0, 4), new("Offsides", 0, 4), new("Saves", 0, 6),
        ],
        Sport.Rugby =>
        [
            new("Possession", 38, 62, StatShape.Share, Group: "General"), new("Territory", 35, 65, StatShape.Share, Group: "General"),
            new("Tackles", 80, 180, Group: "Defence"), new("Missed Tackles", 5, 25, Group: "Defence"),
            new("Clean Breaks", 2, 12, Group: "Attack"), new("Metres Made", 250, 650, Group: "Attack"),
            new("Turnovers Conceded", 6, 18, Group: "Discipline"), new("Penalties Conceded", 6, 14, Group: "Discipline"),
        ],
        _ => [],
    };

    private static List<GameTeamStat> SideStats(Sport sport, ProviderGame game, double progress) =>
        SideStatList(sport).Select(stat =>
        {
            string Value(string side)
            {
                var random = Seeded(game.Id, $"{side} team stat {stat.Label}");
                var value = stat.Min + random.NextDouble() * (stat.Max - stat.Min);
                switch (stat.Shape)
                {
                    case StatShape.Made:
                        var attempted = Math.Max(0, (int)Math.Round(value * progress));
                        return $"{(int)Math.Round(attempted * (0.35 + random.NextDouble() * 0.3))}-{attempted}";
                    case StatShape.Percent:
                        return Text((int)Math.Round(value));
                    default:
                        return Text((int)Math.Round(value * progress));
                }
            }
            switch (stat.Shape)
            {
                case StatShape.Share:
                    var away = (int)Math.Round(stat.Min + Seeded(game.Id, $"team stat {stat.Label}").NextDouble() * (stat.Max - stat.Min));
                    return new GameTeamStat(stat.Group, stat.Label, $"{away}%", $"{100 - away}%");
                case StatShape.Time:
                    var played = (int)Math.Round(3600 * progress);
                    var awaySeconds = (int)Math.Round(played * (0.4 + Seeded(game.Id, "possession").NextDouble() * 0.2));
                    return new GameTeamStat(stat.Group, stat.Label, Clock(awaySeconds), Clock(played - awaySeconds));
                default:
                    return new GameTeamStat(stat.Group, stat.Label, Value("away"), Value("home"), stat.Indent);
            }
        }).ToList();

    private static string Clock(int seconds) => $"{seconds / 60}:{seconds % 60:00}";

    /* ───────── Play-by-Play ───────── */

    private static string Ordinal(int n) => n + (n % 100 is > 10 and < 14 ? "th" : (n % 10) switch { 1 => "st", 2 => "nd", 3 => "rd", _ => "th" });

    /// <summary>
    /// Basketball's and hockey's plays, a group a period played: its scores, with plays made up around them
    /// (misses and rebounds, or shots, hits and penalties) up to the clock, each with the score at the time.
    /// </summary>
    private static List<GamePlayGroup> PeriodPlays(League league, ProviderGame game, ProviderSides sides, int periods, List<ScoredPlay> scored)
    {
        var hockey = league.Sport == Sport.Hockey;
        var seconds = (league.PeriodClockMinutes ?? (hockey ? 20 : 12)) * 60;
        var (homeScore, awayScore) = (0, 0);
        var groups = new List<GamePlayGroup>();
        for (var period = 1; period <= periods; period++)
        {
            var limit = period == periods && game.Status != ProviderStatus.Final ? ElapsedNow(league, game) ?? 1 : 1;
            var random = Seeded(game.Id, $"plays {period}");
            var filler = Enumerable.Range(0, (int)Math.Round((hockey ? 7 : 10) * limit)).Select(index =>
            {
                var home = random.Next(2) == 0;
                var team = home ? sides.Home : sides.Away;
                var (text, kind) = FillerPlay(league, team, home ? sides.Away : sides.Home, random);
                return (Elapsed: random.NextDouble() * limit, Home: home, Team: team.Abbreviation, Text: text, Kind: kind, Score: (ScoredPlay?)null);
            });
            var scores = scored.Where(play => play.Period == period)
                .Select(play => (play.Elapsed, play.Home, play.Team, play.Text, Kind: hockey ? "Shot" : null, Score: (ScoredPlay?)play));
            var plays = new List<GamePeriodPlay>();
            foreach (var play in filler.Concat(scores).OrderBy(play => play.Elapsed))
            {
                if (play.Score is { } score)
                    (homeScore, awayScore) = (score.HomeScore, score.AwayScore);
                var left = (int)Math.Round((1 - play.Elapsed) * seconds);
                plays.Add(new GamePeriodPlay(play.Score?.Clock ?? Clock(left), play.Text, play.Team, awayScore, homeScore, play.Score is not null, play.Kind));
            }
            var name = period <= league.Regulation ? Ordinal(period)
                : hockey ? (period == league.Regulation + 2 ? "SO" : "OT")
                : period == league.Regulation + 1 ? "OT" : $"OT{period - league.Regulation}";
            groups.Add(new GamePlayGroup(name, null, null, plays));
        }
        return groups;
    }

    /// <summary>A play made up for <paramref name="team"/>, any other player in it (a hit's, a steal's) from <paramref name="opponent"/>.</summary>
    private static (string Text, string? Kind) FillerPlay(League league, ProviderTeam team, ProviderTeam opponent, Random random)
    {
        var roster = Roster(league, team.FullName, 9);
        var player = roster[random.Next(roster.Count)];
        var others = Roster(league, opponent.FullName, 9);
        var other = others[random.Next(others.Count)];
        if (league.Sport == Sport.Hockey)
        {
            return random.Next(5) switch
            {
                0 => ($"{player} {Pick(random, "Wrist", "Snap", "Slap")} Shot saved", "Shot"),
                1 => ($"{player} shot missed {Pick(random, "wide", "high")}", "Shot"),
                2 => ($"{player} {Pick(random, "Hooking", "Tripping", "Slashing", "Interference")}", "Penalty"),
                3 => ($"{player} hit {other}", null),
                _ => ($"{player} won faceoff", null),
            };
        }
        return random.Next(4) switch
        {
            0 => ($"{player} misses {random.Next(4, 27)}-foot jumper", null),
            1 => ($"{player} defensive rebound", null),
            2 => ($"{player} bad pass ({other} steals)", null),
            _ => ($"{player} personal foul", null),
        };
    }

    /// <summary>
    /// Baseball's half-innings played: who's batting and who's pitching, its runs as hits that drive them in
    /// and three outs (fewer in the half under way), each with the score after it.
    /// </summary>
    private static List<GamePlayGroup> HalfInnings(League league, ProviderGame game, ProviderSides sides, int periods, List<ScoredPlay> scored)
    {
        var live = game.Status != ProviderStatus.Final;
        var groups = new List<GamePlayGroup>();
        var (homeScore, awayScore) = (0, 0);
        var batterUp = new Dictionary<bool, int> { [true] = 0, [false] = 0 };
        for (var inning = 1; inning <= periods; inning++)
        {
            foreach (var home in new[] { false, true })
            {
                var underWay = live && inning == periods;
                if (home && underWay && game.Phase is ProviderPeriodPhase.InningTop or ProviderPeriodPhase.InningMiddle)
                    continue;
                var current = underWay && (home ? game.Phase == ProviderPeriodPhase.InningBottom : game.Phase == ProviderPeriodPhase.InningTop);
                var (batting, fielding) = home ? (sides.Home, sides.Away) : (sides.Away, sides.Home);
                var lineup = Roster(league, batting.FullName, 12).Take(9).ToList();
                var pitcher = Roster(league, fielding.FullName, 12)[inning <= 6 ? 9 : 10];
                var random = Seeded(game.Id, $"half {inning} {home}");
                string Batter() => lineup[batterUp[home]++ % lineup.Count];
                var events = new List<(double Order, Func<GamePeriodPlay> Play)>();
                var (homeBefore, awayBefore) = (homeScore, awayScore);
                var runs = scored.Where(play => play.Period == inning && play.Home == home).ToList();
                // Its runs in the order they scored, wherever among its outs they come.
                var places = runs.Select(_ => random.NextDouble()).Order().ToList();
                foreach (var (run, at) in runs.Zip(places))
                {
                    var driven = home ? run.HomeScore - homeScore : run.AwayScore - awayScore;
                    var hit = driven >= 4 ? "homered to left" : Pick(random, "singled to center", "doubled to left", "singled to right");
                    var (h, a) = (run.HomeScore, run.AwayScore);
                    events.Add((at, () => new GamePeriodPlay(null, $"{Batter()} {hit}, {Pluralize(driven)} scored.", batting.Abbreviation, a, h, true)));
                    (homeScore, awayScore) = (run.HomeScore, run.AwayScore);
                }
                var outs = current ? game.Situation?.Outs ?? random.Next(3) : 3;
                for (var i = 0; i < outs; i++)
                {
                    var (h, a) = (homeScore, awayScore);
                    var text = Pick(random, "struck out swinging.", "grounded out to second.", "flied out to center.", "lined out to short.", "struck out looking.");
                    events.Add((i == outs - 1 && !current ? 2 : random.NextDouble(), () => new GamePeriodPlay(null, $"{Batter()} {text}", batting.Abbreviation, a, h, false)));
                }
                if (random.Next(3) == 0)
                {
                    var (h, a) = (homeScore, awayScore);
                    events.Add((random.NextDouble(), () => new GamePeriodPlay(null, $"{Batter()} {Pick(random, "walked.", "singled to left.")}", batting.Abbreviation, a, h, false)));
                }
                var plays = events.OrderBy(each => each.Order).Select(each => each.Play()).ToList();
                // Each play has the score after it: a run's, which holds for the plays after it.
                var (homeNow, awayNow) = (homeBefore, awayBefore);
                plays = plays.Select(play =>
                {
                    if (play.Scoring)
                        (homeNow, awayNow) = (play.HomeScore ?? homeNow, play.AwayScore ?? awayNow);
                    return play with { HomeScore = homeNow, AwayScore = awayNow };
                }).ToList();
                if (plays.Count > 0)
                    groups.Add(new GamePlayGroup($"{(home ? "Bottom" : "Top")} {Ordinal(inning)}", batting.Abbreviation,
                        $"{pitcher} pitching for {fielding.Abbreviation}", plays));
            }
        }
        return groups;
    }

    private static string Pluralize(int runs) => runs <= 1 ? "a run" : $"{runs} runs";

    /* ───────── Commentary, lineups and the table ───────── */

    /// <summary>
    /// Soccer's commentary up to the minute: the halves' starts and ends, its goals and cards (its key events
    /// where it has them), and fouls, corners and chances made up between.
    /// </summary>
    private static List<GameCommentary> Commentary(League league, ProviderGame game, ProviderSides sides, List<ScoredPlay> scored)
    {
        var final = game.Status == ProviderStatus.Final;
        var now = final ? 95 : Minute(game.DisplayClock) ?? 45;
        var lines = new List<(double Minute, GameCommentary Line)>
        {
            (-2, new(null, "Lineups are announced and players are warming up.", null)),
            (-1, new(null, "First Half begins.", null)),
        };
        var (home, away) = (0, 0);
        var goals = new List<(double Minute, bool Home)>();
        string Goal(double minute, bool forHome, string text)
        {
            goals.Add((minute, forHome));
            if (forHome) home++; else away++;
            return $"Goal! {sides.Home.FullName} {home}, {sides.Away.FullName} {away}. {text}";
        }
        string TeamName(string abbreviation) => abbreviation == sides.Home.Abbreviation ? sides.Home.FullName : sides.Away.FullName;
        if (game.KeyEvents.Count > 0)
        {
            foreach (var key in game.KeyEvents.OrderBy(key => Minute(key.Clock) ?? 0))
            {
                var minute = Minute(key.Clock) ?? 0;
                var who = key.Player ?? "A player";
                var line = key.Kind switch
                {
                    KeyEventKind.Goal or KeyEventKind.PenaltyGoal => new GameCommentary(key.Clock,
                        Goal(minute, key.Team == sides.Home.Abbreviation, $"{who} ({TeamName(key.Team)}) scores."), "Goal"),
                    KeyEventKind.OwnGoal => new GameCommentary(key.Clock,
                        Goal(minute, key.Team == sides.Home.Abbreviation, $"Own Goal by {who}."), "Goal"),
                    KeyEventKind.YellowCard => new GameCommentary(key.Clock, $"{who} ({TeamName(key.Team)}) is shown the yellow card.", "Card"),
                    KeyEventKind.RedCard => new GameCommentary(key.Clock, $"{who} ({TeamName(key.Team)}) is shown the red card.", "Card"),
                    _ => null,
                };
                if (line is not null)
                    lines.Add((minute, line));
            }
        }
        else
        {
            foreach (var play in scored)
                lines.Add((Minute(play.Clock) ?? 0, new GameCommentary(play.Clock, Goal(Minute(play.Clock) ?? 0, play.Home, play.Text), "Goal")));
        }
        var random = Seeded(game.Id, "commentary");
        for (var minute = 3; minute < Math.Min(now, 90); minute += random.Next(3, 9))
        {
            var home2 = random.Next(2) == 0;
            var team = home2 ? sides.Home : sides.Away;
            var player = Roster(league, team.FullName, 13)[random.Next(13)];
            var text = random.Next(4) switch
            {
                0 => $"Foul by {player} ({team.FullName}).",
                1 => $"Corner, {team.FullName}. Conceded by {player}.",
                2 => $"Attempt missed. {player} ({team.FullName}) {Pick(random, "right footed", "left footed")} shot from outside the box misses to the {Pick(random, "left", "right")}.",
                _ => $"Offside, {team.FullName}. {player} is caught offside.",
            };
            lines.Add((minute + 0.5, new GameCommentary($"{minute}'", text, null)));
        }
        if (now > 45 || game.Period > 1)
        {
            var (homeAtHalf, awayAtHalf) = (goals.Count(goal => goal.Minute < 45.8 && goal.Home), goals.Count(goal => goal.Minute < 45.8 && !goal.Home));
            lines.Add((45.8, new GameCommentary("45'+2'", $"First Half ends, {sides.Home.FullName} {homeAtHalf}, {sides.Away.FullName} {awayAtHalf}.", null)));
            lines.Add((45.9, new GameCommentary(null, "Second Half begins.", null)));
        }
        if (final)
            lines.Add((99, new GameCommentary("90'+4'", $"Match ends, {sides.Home.FullName} {home}, {sides.Away.FullName} {away}.", null)));
        return lines.OrderBy(line => line.Minute).Select(line => line.Line).ToList();
    }

    /// <summary>A soccer clock's minute ("67'", "45'+2'" is 45.2); null for none.</summary>
    private static double? Minute(string? clock)
    {
        if (string.IsNullOrEmpty(clock))
            return null;
        var parts = clock.Replace("'", "", StringComparison.Ordinal).Split('+');
        return int.TryParse(parts[0], CultureInfo.InvariantCulture, out var minute)
            ? minute + (parts.Length > 1 && int.TryParse(parts[1], CultureInfo.InvariantCulture, out var added) ? added / 10.0 : 0)
            : null;
    }

    /// <summary>A rugby side's matchday squad, 1 to 23, as its Player Stats lists them.</summary>
    private static GameLineup Lineup(League league, ProviderTeam team) =>
        new(team.Abbreviation, Roster(league, team.FullName, RugbyPositions.Length).Select((name, index) =>
            new GameLineupPlayer(Text(index + 1), name, RugbyPositions[index], index < 15)).ToList());

    private static readonly string[] SixNations = ["England", "France", "Ireland", "Italy", "Scotland", "Wales"];

    /// <summary>
    /// Rugby's table: the Six Nations' six when it's theirs, else the two sides, each with a made-up record
    /// whose points add up (4 a win, 2 a draw, and bonus points).
    /// </summary>
    private static GameStandings Table(League league, ProviderGame game, ProviderSides sides)
    {
        var teams = new[] { sides.Home.FullName, sides.Away.FullName }.All(SixNations.Contains) ? SixNations : [sides.Away.FullName, sides.Home.FullName];
        var played = 1 + Seeded(league.Key, "table round").Next(5);
        var rows = teams.Select(team =>
        {
            var random = Seeded(league.Key, $"{team} table");
            var won = random.Next(played + 1);
            var drawn = random.Next(played - won + 1) / 2;
            var lost = played - won - drawn;
            var bonus = random.Next(played + 1);
            var points = 4 * won + 2 * drawn + bonus;
            var difference = random.Next(-60, 61);
            return (Team: team, Points: points, Values: new List<string>
                { Text(played), Text(won), Text(drawn), Text(lost), difference > 0 ? $"+{difference}" : Text(difference), Text(bonus), Text(points) });
        }).OrderByDescending(row => row.Points).ToList();
        return new GameStandings(league.Name, ["GP", "W", "D", "L", "PD", "BP", "P"], rows.Select(row => new GameStandingsRow(row.Team, row.Values)).ToList());
    }
}
