using System.Globalization;
using ScoreMap.Server.GameFeed;
using ScoreMap.Server.Games;
using ScoreMap.Server.Sports;
using ScoreMap.Server.Sports.Shared;
using static ScoreMap.Server.Sports.Shared.ScenarioFabrication;

namespace ScoreMap.Server.Scenarios;

/// <summary>
/// The event panel's details for a made-up game (a scenario's, a demo's or the welcome tour's), shaped as
/// ESPN's summary is mapped so the panel needs nothing of its own for them: something in each tab the
/// game's sport has, made up from the game itself. Each part is picked by the game's id, so a game gets
/// the same details every time it's asked about, and they grow as it goes on: a period's score once it
/// has begun, scoring plays as its scores rise, drives and players' stats in step with how far through
/// it is. Nothing need add up (a line score needn't sum to the score), but nothing is below zero, and
/// only football has drives. An event not yet started has only a preview video, its networks, each side's
/// chance of winning, and rugby's lineups and table. Videos
/// go to ESPN's home page, as a scenario game's ESPN link does (see <see cref="ScenarioLinks"/>), and play
/// a public sample stream in the in-app player, so it can be tried on a local run; demos and the welcome
/// tour leave that out (see <see cref="GameDetailsEndpoint"/>).
/// </summary>
public static partial class ScenarioGameDetails
{
    private const string VideoPage = "https://www.espn.com/";

    /// <summary>Mux's public HLS test stream (Big Buck Bunny), which any site may load.</summary>
    private static readonly VideoPlayback SampleVideo = new("hls", "https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8");

    public static GameDetails For(League league, ProviderGame game, int? tourFootballPlays = null)
    {
        if (league.Sport == Sport.Tennis && game.Contest is ProviderSides)
            game = TennisScenario.Written(game);
        var broadcasts = Broadcasts(league, game);
        if (!Started(game))
            return WithBeforeStartTabs(GameDetails.Empty with { Videos = Videos(league, game, progress: 0), Broadcasts = broadcasts }, league, game);

        var progress = Progress(league, game);
        var videos = Videos(league, game, progress);
        switch (game.Contest)
        {
            case ProviderSides sides:
                var periods = PlayedPeriods(league, game);
                var drives = league.Sport == Sport.Football
                    ? FootballReplay.At(league, game, tourFootballPlays).Drives
                    : [];
                var scored = ScoringEvents(league, game, periods);
                var details = new GameDetails(
                    PeriodScores(league, game, periods, scored), sides.Home.Score?.ToString(CultureInfo.InvariantCulture),
                    sides.Away.Score?.ToString(CultureInfo.InvariantCulture), Scoring(league, scored),
                    drives,
                    [TeamStats(league, game, sides.Home, progress), TeamStats(league, game, sides.Away, progress)],
                    videos, broadcasts);
                return WithTabs(details, league, game, sides, progress, periods, scored);
            case ProviderField field:
                var leaders = FieldStats(league, game, field);
                return GameDetails.Empty with
                {
                    Stats = leaders.Players.Count > 0 ? [new GameStatTeam(league.Name, [leaders])] : [],
                    Videos = videos,
                    Broadcasts = broadcasts,
                };
            case ProviderBouts card:
                var bouts = BoutStats(game, card);
                return GameDetails.Empty with
                {
                    Stats = bouts.Count > 0 ? [new GameStatTeam(league.Name, bouts)] : [],
                    Videos = videos,
                    Broadcasts = broadcasts,
                };
            default:
                return GameDetails.Empty with { Videos = videos, Broadcasts = broadcasts };
        }
    }

    private static bool Started(ProviderGame game) =>
        game.Status is ProviderStatus.InProgress or ProviderStatus.Delayed or ProviderStatus.Final or ProviderStatus.Suspended
        && game.Contest switch
        {
            ProviderSides sides => sides.Home.Score is not null || sides.Away.Score is not null,
            ProviderBouts card => card.Bouts.Any(bout => bout.Status != ProviderStatus.Scheduled),
            _ => true,
        };

    /// <summary>How far through the game is, from a little above 0 to 1 once it's over.</summary>
    private static double Progress(League league, ProviderGame game)
    {
        if (game.Status == ProviderStatus.Final)
            return 1;
        return game.Contest switch
        {
            ProviderBouts card => Math.Max(0.1, (double)card.Bouts.Count(bout => bout.Status != ProviderStatus.Scheduled) / card.Bouts.Count),
            // A race's laps say nothing without its length, which the game doesn't give.
            _ when league.Sport == Sport.Racing => 0.5,
            _ when game.Period is { } period => Math.Clamp((period - 0.5) / Math.Max(1, league.Regulation), 0.1, 1),
            _ => 0.5,
        };
    }

    private static int PlayedPeriods(League league, ProviderGame game) => game.Status == ProviderStatus.Final
        ? Math.Max(game.Period ?? league.Regulation, league.Regulation)
        : Math.Max(game.Period ?? 1, 1);

    /// <summary>
    /// The score by period, each side's points in it summed from its scores (see <see cref="ScoringEvents"/>),
    /// so it adds up to the game's score; none for a period not yet played, nor the home side's half of an
    /// inning it hasn't batted in yet.
    /// </summary>
    private static List<GamePeriodScore> PeriodScores(League league, ProviderGame game, int periods, List<ScoredPlay> scored)
    {
        if (league.Sport is not (Sport.Football or Sport.Basketball or Sport.Hockey or Sport.Baseball))
            return [];
        // In the top of an inning, the home side hasn't batted in it yet.
        var homeYetToBat = league.Sport == Sport.Baseball && game.Status != ProviderStatus.Final
            && game.Phase is ProviderPeriodPhase.InningTop or ProviderPeriodPhase.InningMiddle;
        string Points(int period, bool home) =>
            scored.Where(play => play.Period == period && play.Home == home).Sum(play => play.Points).ToString(CultureInfo.InvariantCulture);
        return Enumerable.Range(1, Math.Max(periods, league.Regulation)).Select(period => new GamePeriodScore(
            GamePeriodScore.LabelFor(league, period),
            period > periods || (period == periods && homeYetToBat) ? null : Points(period, home: true),
            period > periods ? null : Points(period, home: false))).ToList();
    }

    /// <summary>
    /// A score: its period, clock and phase, the side (home or not, and its abbreviation), what happened, its
    /// points, and both sides' scores after it.
    /// </summary>
    private sealed record ScoredPlay(int Period, double Elapsed, string? Clock, ProviderPeriodPhase Phase, bool Home, string Team,
        string Text, int Points, int HomeScore, int AwayScore, GameScorer? Scorer = null);

    /// <summary>The game's scores so far, in the order they came, made up to reach each side's score.</summary>
    private static List<ScoredPlay> ScoringEvents(League league, ProviderGame game, int periods)
    {
        if (league.Sport == Sport.Football)
        {
            var home = 0;
            var away = 0;
            return FootballScoring.For(league, game).Select(score =>
            {
                if (score.Home)
                    home += score.Points;
                else
                    away += score.Points;
                var elapsed = 1 - score.SecondsLeft / (60.0 * (league.PeriodClockMinutes ?? 15));
                return new ScoredPlay(score.Period, elapsed, FootballScoring.Clock(score.SecondsLeft), ProviderPeriodPhase.Playing,
                    score.Home, score.Team, score.Text, score.Points, home, away);
            }).ToList();
        }
        if (league.Sport == Sport.Tennis)
            return [];
        var sport = ScenarioSports.For(league);
        var sides = game.Sides();
        var plays = new List<(int Period, double Elapsed, bool Home, int Points, string Text, string? Clock, ProviderPeriodPhase Phase, GameScorer? Scorer)>();
        foreach (var (team, home) in new[] { (sides.Home, true), (sides.Away, false) })
        {
            var remaining = team.Score ?? 0;
            var sizes = Seeded(game.Id, $"{team.Abbreviation} scoring");
            // Cricket's plays are its wickets, ten at most.
            var most = league.Sport == Sport.Cricket ? 10 : 100;
            for (var i = 0; remaining > 0 && i < most; i++)
            {
                var points = Math.Min(remaining, NextScore(league.Sport, sizes));
                remaining -= points;
                var random = Seeded(game.Id, $"{team.Abbreviation} score {i}");
                var period = ScoringPeriod(league, game, team, home, periods, random);
                var elapsed = random.NextDouble();
                if (period == periods && game.Status != ProviderStatus.Final && ElapsedNow(league, game) is { } now)
                    elapsed *= now;
                var scorer = league.Sport == Sport.Hockey ? HockeyScorer(league, team, random) : null;
                var text = scorer is null ? PlayText(league.Sport, sport, points, random) : HockeyGoalText(scorer, random);
                var (clock, phase) = ScoringClock(league, period, elapsed, home, random);
                plays.Add((period, elapsed, home, points, text, clock, phase, scorer));
            }
        }

        var (homeRunning, awayRunning) = (0, 0);
        var scored = new List<ScoredPlay>();
        // An inning's top comes before its bottom, whenever in each half its runs come.
        var halves = league.Sport == Sport.Baseball;
        foreach (var play in plays.OrderBy(play => play.Period).ThenBy(play => halves && play.Home).ThenBy(play => play.Elapsed))
        {
            if (play.Home)
                homeRunning += play.Points;
            else
                awayRunning += play.Points;
            var team = play.Home ? sides.Home.Abbreviation : sides.Away.Abbreviation;
            scored.Add(new ScoredPlay(play.Period, play.Elapsed, play.Clock, play.Phase, play.Home, team, play.Text, play.Points, homeRunning, awayRunning,
                play.Scorer));
        }
        return scored;
    }

    private static List<GameScoringPlay> Scoring(League league, List<ScoredPlay> scored)
    {
        // Cricket's sides bat in turn, so a running score of both says nothing.
        var running = league.Sport != Sport.Cricket;
        return scored.Select(play => new GameScoringPlay(play.Team, play.Text,
            ClockLine.When(new ProviderScoringPlay(play.Team, play.Text, play.Period, play.Clock, play.Phase), league),
            running ? play.HomeScore : null, running ? play.AwayScore : null) { Scorer = play.Scorer }).ToList();
    }

    /// <summary>
    /// A hockey goal's scorer and up to two who assisted, skaters from the team's box score, each with a made-up
    /// season's count, as ESPN's feed gives them.
    /// </summary>
    private static GameScorer HockeyScorer(League league, ProviderTeam team, Random random)
    {
        var skaters = Players(league, team, "Forwards").Concat(Players(league, team, "Defense")).Select(player => player.Name)
            .OrderBy(_ => random.Next()).ToList();
        int Season(string name, string what, int most) => Seeded(league.Key, $"{team.FullName} {name} {what}").Next(1, most);
        var assists = skaters.Skip(1).Take(random.Next(3)).Select(name => new GameAssist(name, Season(name, "assists", 40))).ToList();
        return new GameScorer(skaters[0], null, Season(skaters[0], "goals", 30), assists);
    }

    /// <summary>A hockey goal as ESPN's feed writes it ("Ben Chiarot Goal (1) Tip-In, assists: J.T. Compher (5)").</summary>
    private static string HockeyGoalText(GameScorer scorer, Random random)
    {
        var shot = Pick(random, "Wrist Shot", "Snap Shot", "Slap Shot", "Backhand", "Tip-In", "Deflected");
        var assists = scorer.Assists.Count == 0 ? ", unassisted"
            : $", assists: {string.Join(", ", scorer.Assists.Select(assist => $"{assist.Name} ({assist.SeasonAssists})"))}";
        return $"{scorer.Name} Goal ({scorer.SeasonGoals}) {shot}{assists}";
    }

    private static int NextScore(Sport sport, Random random) => sport switch
    {
        Sport.Basketball => OneOf(random, 2, 2, 2, 2, 3, 3, 1, 1),
        Sport.Baseball => OneOf(random, 1, 1, 1, 1, 2, 2, 3, 4),
        Sport.Rugby => OneOf(random, 7, 7, 5, 3, 3),
        Sport.Cricket => random.Next(5, 45),
        _ => 1,
    };

    private static int ScoringPeriod(League league, ProviderGame game, ProviderTeam team, bool home, int periods, Random random)
    {
        if (league.Sport == Sport.Cricket)
            return team.Innings?.Target is null ? 1 : 2;
        var last = periods;
        // A home side's runs come in the bottom of an inning, which the current one may not have reached.
        if (league.Sport == Sport.Baseball && home && game.Status != ProviderStatus.Final
            && game.Phase is ProviderPeriodPhase.InningTop or ProviderPeriodPhase.InningMiddle)
            last = Math.Max(1, periods - 1);
        return 1 + random.Next(last);
    }

    /// <summary>How far through the current period play is, from its clock; null when it can't tell.</summary>
    private static double? ElapsedNow(League league, ProviderGame game)
    {
        var clock = game.DisplayClock;
        if (string.IsNullOrEmpty(clock))
            return null;
        if (league.Sport is Sport.Soccer or Sport.Rugby)
        {
            var half = league.Sport == Sport.Soccer ? 45 : 40;
            return int.TryParse(clock.Split('\'', '+')[0], out var minute)
                ? Math.Clamp((minute - half * ((game.Period ?? 1) - 1)) / (double)half, 0, 1)
                : null;
        }
        if (league.PeriodClockMinutes is not { } minutes)
            return null;
        var parts = clock.Split(':');
        if (parts.Length != 2 || !int.TryParse(parts[0], out var left) || !double.TryParse(parts[1], CultureInfo.InvariantCulture, out var seconds))
            return null;
        return Math.Clamp(1 - (left * 60 + seconds) / (minutes * 60.0), 0, 1);
    }

    private static (string? Clock, ProviderPeriodPhase Phase) ScoringClock(League league, int period, double elapsed, bool home, Random random)
    {
        switch (league.Sport)
        {
            case Sport.Baseball:
                return (null, home ? ProviderPeriodPhase.InningBottom : ProviderPeriodPhase.InningTop);
            case Sport.Soccer or Sport.Rugby:
                var half = league.Sport == Sport.Soccer ? 45 : 40;
                return ($"{half * (Math.Min(period, 2) - 1) + 1 + (int)(elapsed * (half - 1))}'", ProviderPeriodPhase.Playing);
            case Sport.Cricket:
                return ($"{1 + (int)(elapsed * 19)}.{random.Next(6)} ov", ProviderPeriodPhase.Playing);
            default:
                var left = (int)Math.Round((1 - elapsed) * (league.PeriodClockMinutes ?? 15) * 60);
                return ($"{left / 60}:{left % 60:00}", ProviderPeriodPhase.Playing);
        }
    }

    private static string PlayText(Sport sport, SportScenario scenario, int points, Random random) => sport switch
    {
        Sport.Soccer => $"{Player(random)} Goal - {Pick(random, "Right Footed Shot", "Left Footed Shot", "Header", "Penalty")}, assisted by {Player(random)}",
        Sport.Rugby => points switch
        {
            7 => $"{Player(random)} Try, {Player(random)} Conversion",
            5 => $"{Player(random)} Try",
            _ => $"{Player(random)} Penalty Goal",
        },
        Sport.Cricket => $"{Player(random)} c {Player(random)} b {Player(random)} {points}",
        _ => scenario.ScoringPlayText(points, random) ?? $"{Player(random)} scores",
    };

    private enum Shape
    {
        /// <summary>A count that grows through the game.</summary>
        Count,

        /// <summary>Made of attempted ("7/12"), growing through the game; "-" between them unless the label has "/".</summary>
        Made,

        /// <summary>Thrown and of them good, as baseball's pitches and strikes ("87-56"), growing through the game.</summary>
        Thrown,

        /// <summary>Innings pitched, whole and thirds as baseball writes them ("5.1", "6.2"), growing through the game.</summary>
        Innings,

        /// <summary>A rate with one decimal ("142.5"), not growing.</summary>
        Rate,

        /// <summary>An earned run average, to two decimals ("3.45"), not growing.</summary>
        EarnedRunAverage,

        Percent,

        /// <summary>A rate to three decimals, written as ESPN writes a save percentage (".912").</summary>
        Fraction,
    }

    private sealed record Column(string Label, double Min, double Max, Shape Shape = Shape.Count);

    /// <summary>A table of a team's players: its name, its players' positions (one each), and its columns.</summary>
    private sealed record Section(string Name, string[] Positions, params Column[] Columns)
    {
        public int Players => Positions.Length;
    }

    private static string[] None(int count) => new string[count];

    // The six sports with their own tabs have ESPN's tables (see EspnGameFeedProvider.Tabs.cs); soccer's and rugby's
    // are their Player Stats, the same players as their lineups.
    private static Section[] Sections(Sport sport) => sport switch
    {
        Sport.Football =>
        [
            new("Passing", ["QB"], new("C/ATT", 18, 42, Shape.Made), new("YDS", 120, 380), new("AVG", 5, 9, Shape.Rate), new("TD", 0, 4), new("INT", 0, 2)),
            new("Rushing", ["RB", "RB", "QB"], new("CAR", 3, 22), new("YDS", 5, 130), new("AVG", 2, 7, Shape.Rate), new("TD", 0, 2), new("LONG", 4, 45)),
            new("Receiving", ["WR", "WR", "TE", "RB"], new("REC", 1, 9), new("YDS", 8, 140), new("AVG", 6, 18, Shape.Rate), new("TD", 0, 2), new("LONG", 8, 55)),
        ],
        Sport.Basketball =>
        [
            new("Starters", ["G", "G", "F", "F", "C"], new("MIN", 22, 38), new("PTS", 4, 32), new("FG", 4, 20, Shape.Made), new("3PT", 0, 9, Shape.Made),
                new("FT", 0, 9, Shape.Made), new("REB", 1, 12), new("AST", 0, 10), new("TO", 0, 4), new("STL", 0, 3), new("BLK", 0, 3), new("PF", 0, 5)),
            new("Bench", ["G", "F", "F", "C"], new("MIN", 6, 22), new("PTS", 0, 14), new("FG", 1, 8, Shape.Made), new("3PT", 0, 4, Shape.Made),
                new("FT", 0, 4, Shape.Made), new("REB", 0, 6), new("AST", 0, 4), new("TO", 0, 2), new("STL", 0, 2), new("BLK", 0, 2), new("PF", 0, 4)),
        ],
        Sport.Baseball =>
        [
            new("Hitting", ["CF", "SS", "1B", "DH", "3B", "RF", "LF", "C", "2B"], new("AB", 3, 5), new("R", 0, 2), new("H", 0, 2.9), new("RBI", 0, 3),
                new("HR", 0, 1.2), new("BB", 0, 2), new("K", 0, 3), new("AVG", 0.18, 0.33, Shape.Fraction)),
            new("Pitching", ["SP", "RP", "RP"], new("IP", 1, 7, Shape.Innings), new("H", 0, 8), new("R", 0, 5), new("ER", 0, 5), new("BB", 0, 4), new("K", 0, 10),
                new("PC-ST", 15, 105, Shape.Thrown), new("ERA", 1.8, 5.5, Shape.EarnedRunAverage)),
        ],
        Sport.Hockey =>
        [
            new("Forwards", ["C", "LW", "RW", "C", "LW", "RW"], new("G", 0, 2), new("A", 0, 2), new("+/-", -2, 2.9), new("S", 0, 6), new("BS", 0, 3),
                new("PIM", 0, 4), new("HT", 0, 5), new("TOI", 12, 22)),
            new("Defense", ["D", "D", "D", "D"], new("G", 0, 1.3), new("A", 0, 2), new("+/-", -2, 2.9), new("S", 0, 4), new("BS", 0, 5),
                new("PIM", 0, 4), new("HT", 0, 5), new("TOI", 16, 26)),
            new("Goalies", ["G"], new("SA", 18, 40), new("GA", 0, 4), new("SV", 16, 38), new("SV%", 0.88, 0.95, Shape.Fraction)),
        ],
        Sport.Soccer =>
        [
            new("Goalkeepers", ["G"], new("SV", 0, 7), new("GA", 0, 3), new("YC", 0, 1.2), new("RC", 0, 1.05)),
            new("Outfield Players", ["D", "D", "D", "D", "M", "M", "M", "F", "F", "F", "M", "F"], new("G", 0, 1.4), new("A", 0, 1.4), new("SHOT", 0, 5),
                new("SOG", 0, 3), new("FC", 0, 3), new("FA", 0, 3), new("OF", 0, 2), new("YC", 0, 1.2), new("RC", 0, 1.03)),
        ],
        Sport.Rugby =>
        [
            new("Player Stats", RugbyPositions, new("PTS", 0, 8), new("T", 0, 1.4), new("TA", 0, 1.3), new("CG", 0, 1.2), new("PG", 0, 1.2),
                new("R", 0, 14), new("MR", 0, 90), new("CB", 0, 3), new("DB", 0, 5), new("TC", 0, 15), new("YC", 0, 1.1), new("RC", 0, 1.02)),
        ],
        Sport.Cricket =>
        [
            new("Batting", None(6), new("R", 0, 75), new("B", 2, 55), new("4s", 0, 7), new("6s", 0, 4), new("SR", 80, 190, Shape.Rate)),
            new("Bowling", None(4), new("O", 1, 4), new("R", 12, 48), new("W", 0, 3), new("ECON", 6, 11, Shape.Rate)),
        ],
        Sport.Tennis =>
        [
            new("Serve", None(1), new("ACES", 0, 14), new("DF", 0, 6), new("1ST%", 55, 75, Shape.Percent), new("BP WON", 0, 5)),
        ],
        _ => [],
    };

    /// <summary>Rugby's positions by shirt number, 1 to 23: the forwards, the backs, then the replacements.</summary>
    private static readonly string[] RugbyPositions =
        ["P", "H", "P", "L", "L", "F", "F", "N8", "SH", "FH", "W", "C", "C", "W", "FB", "R", "R", "R", "R", "R", "R", "R", "R"];

    private static GameStatTeam TeamStats(League league, ProviderGame game, ProviderTeam team, double progress)
    {
        var sections = Sections(league.Sport);
        // A tennis side is its player; any other side's players are the same in each of its games.
        var roster = league.Sport == Sport.Tennis ? [team.FullName] : Roster(league, team.FullName, sections.Sum(section => section.Players));
        var next = 0;
        return new GameStatTeam(team.Abbreviation, sections.Select(section =>
        {
            var players = roster.Skip(next).Take(section.Players).Select((name, index) => new GameStatPlayer(name,
                section.Columns.Select(column => Value(column, Seeded(game.Id, $"{team.Abbreviation} {section.Name} {name} {column.Label}"), progress))
                    .ToList()) { Position = section.Positions[index] }).ToList();
            next += section.Players;
            return new GameStatSection(section.Name, section.Columns.Select(column => column.Label).ToList(), players);
        }).ToList());
    }

    /// <summary>
    /// The players in one of a team's box score tables ("Hitting"), each with their position, as its box score
    /// lists them in every game: so a scenario's situation can name the batter and pitcher it shows.
    /// </summary>
    internal static List<(string Name, string Position)> Players(League league, ProviderTeam team, string section)
    {
        var sections = Sections(league.Sport);
        var roster = Roster(league, team.FullName, sections.Sum(s => s.Players));
        var skip = 0;
        foreach (var each in sections)
        {
            if (each.Name == section)
                return roster.Skip(skip).Take(each.Players).Zip(each.Positions).ToList();
            skip += each.Players;
        }
        return [];
    }

    private static string Value(Column column, Random random, double progress)
    {
        var value = column.Min + random.NextDouble() * (column.Max - column.Min);
        switch (column.Shape)
        {
            case Shape.Made:
                var attempted = (int)Math.Round(value * progress);
                var made = (int)Math.Round(attempted * (0.4 + random.NextDouble() * 0.35));
                return $"{made}{(column.Label.Contains('/') ? "/" : "-")}{attempted}";
            case Shape.Thrown:
                var thrown = (int)Math.Round(value * progress);
                return $"{thrown}-{(int)Math.Round(thrown * (0.58 + random.NextDouble() * 0.1))}";
            case Shape.Innings:
                var outs = (int)Math.Round(value * progress * 3);
                return $"{outs / 3}.{outs % 3}";
            case Shape.Rate:
                return value.ToString("0.0", CultureInfo.InvariantCulture);
            case Shape.EarnedRunAverage:
                return value.ToString("0.00", CultureInfo.InvariantCulture);
            case Shape.Count when column.Min < 0:
                // A plus-minus, which isn't a count, so doesn't grow.
                var plusMinus = (int)Math.Floor(value);
                return plusMinus > 0 ? $"+{Text(plusMinus)}" : Text(plusMinus);
            case Shape.Percent:
                return $"{(int)value}%";
            case Shape.Fraction:
                return value.ToString(".000", CultureInfo.InvariantCulture);
            default:
                return ((int)Math.Round(value * progress)).ToString(CultureInfo.InvariantCulture);
        }
    }

    /// <summary>A golf leaderboard's rounds, or a race's laps, laps led and pit stops, for the field's front.</summary>
    private static GameStatSection FieldStats(League league, ProviderGame game, ProviderField field)
    {
        var front = field.Entries.Take(league.Sport == Sport.Golf ? 10 : 12).ToList();
        if (league.Sport == Sport.Golf)
        {
            var rounds = game.Status == ProviderStatus.Final ? 4 : Math.Clamp(game.Period ?? 1, 1, 4);
            var columns = Enumerable.Range(1, rounds).Select(round => $"R{round}").Append("TOT").ToList();
            return new GameStatSection("Rounds", columns, front.Select(entrant =>
            {
                var strokes = Enumerable.Range(1, rounds).Select(round =>
                {
                    var full = Seeded(game.Id, $"{entrant.Name} round {round}").Next(64, 77);
                    // The round under way counts the holes played of it.
                    var holes = round < rounds || game.Status == ProviderStatus.Final ? 18 : entrant.Thru ?? 18;
                    return (int)Math.Round(full * holes / 18.0);
                }).ToList();
                return new GameStatPlayer(entrant.Name, [.. strokes.Select(Text), Text(strokes.Sum())]);
            }).ToList());
        }

        var laps = game.Period ?? 0;
        return new GameStatSection("Running order", ["LAPS", "LED", "PITS"], front.Select((entrant, index) =>
        {
            var random = Seeded(game.Id, $"{entrant.Name} race");
            var completed = Math.Max(0, laps - (index == 0 ? 0 : random.Next(0, 3)));
            var led = (int)Math.Round(random.NextDouble() * Math.Min(completed, 40) / (index + 1));
            var pits = laps == 0 ? 0 : random.Next(0, 5);
            return new GameStatPlayer(entrant.Name, [Text(completed), Text(led), Text(pits)]);
        }).ToList());
    }

    /// <summary>Each bout's strikes and takedowns so far, from the card's opener up to the bout on now.</summary>
    private static List<GameStatSection> BoutStats(ProviderGame game, ProviderBouts card)
    {
        Column[] columns = [new("SIG STR", 5, 90), new("TD", 0, 4), new("KD", 0, 1.4), new("SUB", 0, 2)];
        return card.Bouts.Where(bout => bout.Status != ProviderStatus.Scheduled).Reverse().Select(bout =>
        {
            var progress = bout.Status == ProviderStatus.Final
                ? 1
                : Math.Clamp(((bout.Round ?? 1) - 0.5) / Math.Max(1, bout.ScheduledRounds), 0.1, 1);
            return new GameStatSection($"{bout.First.Name} vs. {bout.Second.Name}", columns.Select(column => column.Label).ToList(),
                new[] { bout.First, bout.Second }.Select(fighter => new GameStatPlayer(fighter.Name, columns.Select(column =>
                    Value(column, Seeded(game.Id, $"{bout.Id} {fighter.Name} {column.Label}"), progress)).ToList())).ToList());
        }).DistinctBy(section => section.Name).ToList();
    }

    private static List<GameVideo> Videos(League league, ProviderGame game, double progress)
    {
        var random = Seeded(game.Id, "videos");
        var (who, star, rival) = game.Contest switch
        {
            ProviderSides sides when league.Sport == Sport.Tennis => ($"{sides.Away.FullName} vs. {sides.Home.FullName}",
                sides.Home.FullName, sides.Away.FullName),
            ProviderSides sides => ($"{sides.Away.FullName} vs. {sides.Home.FullName}",
                Roster(league, sides.Home.FullName, 1)[0], Roster(league, sides.Away.FullName, 1)[0]),
            ProviderField { Entries.Count: > 1 } field => (game.Note ?? league.Name, field.Entries[0].Name, field.Entries[1].Name),
            ProviderBouts { Bouts.Count: > 0 } card => ($"{card.Bouts[0].First.Name} vs. {card.Bouts[0].Second.Name}",
                card.Bouts[0].First.Name, card.Bouts[0].Second.Name),
            _ => (game.Note ?? league.Name, null, null),
        };
        var moment = random.Next(3);
        List<string> titles = progress == 0 ? [$"Preview: {who}"] :
        [
            $"Highlights: {who}",
            .. star is null ? Array.Empty<string>() : [$"{star} {Moment(league.Sport, moment)}"],
            .. rival is null ? Array.Empty<string>() : [$"{rival} {Moment(league.Sport, (moment + 1 + random.Next(2)) % 3)}"],
            $"Best plays: {who}",
            game.Status == ProviderStatus.Final ? $"Recap: {who}" : $"Inside the action: {who}",
        ];
        var count = progress == 0 ? 1 : Math.Min(titles.Count, 2 + (int)(progress * 3));
        return titles.Take(count).Select((title, index) =>
            new GameVideo(title, $"{VideoPage}#scenario-video-{index + 1}", random.Next(30, 241), Playback: SampleVideo)).ToList();
    }

    /// <summary>One of three highlights in <paramref name="sport"/>, by <paramref name="which"/>, so two players' differ.</summary>
    private static string Moment(Sport sport, int which) => (sport switch
    {
        Sport.Football => new[] { "breaks free for a big gain", "makes a diving catch", "strips the ball loose" },
        Sport.Basketball => new[] { "throws down a huge dunk", "buries a deep three", "swats it away" },
        Sport.Baseball => new[] { "crushes a home run", "makes a diving stop", "strikes out the side" },
        Sport.Hockey => new[] { "buries a one-timer", "robs a sure goal", "dangles through the defense" },
        Sport.Soccer => new[] { "curls one into the top corner", "makes a stunning save", "slots home a penalty" },
        Sport.Rugby => new[] { "powers over for a try", "makes a try-saving tackle", "breaks the line" },
        Sport.Cricket => new[] { "smashes a six over long-on", "takes a stunning catch", "bowls a beauty" },
        Sport.Tennis => new[] { "fires a winner down the line", "saves a break point", "hits a stunning lob" },
        Sport.Golf => new[] { "drains a long birdie putt", "holes out from the bunker", "eagles the par 5" },
        Sport.Racing => new[] { "makes a bold pass for the lead", "pulls off a quick pit stop", "survives a near miss" },
        Sport.Mma => new[] { "lands a huge right hand", "locks in a tight choke", "scores a big takedown" },
        _ => ["makes a huge play", "makes a big play", "comes up big"],
    })[which];

    /// <summary>A made-up game's TV networks for its list card: those its event panel lists, joined ("ESPN, ABC").</summary>
    public static string Tv(League league, ProviderGame game) => string.Join(", ", Broadcasts(league, game));

    private static List<string> Broadcasts(League league, ProviderGame game)
    {
        var networks = league.Sport switch
        {
            Sport.Football => new[] { "ESPN", "ABC", "FOX", "CBS", "NBC", "ESPN2", "NFL Network", "Prime Video", "Netflix", "YouTube" },
            Sport.Basketball => ["ESPN", "ABC", "TNT", "NBA TV", "ESPN2", "CBS", "NBC", "Peacock", "Prime Video"],
            Sport.Baseball => ["FOX", "FS1", "TBS", "ESPN", "MLB Network", "Apple TV", "NBC", "Netflix"],
            Sport.Hockey => ["ESPN", "TNT", "truTV", "NHL Network", "ESPN+", "Sportsnet", "Prime Video"],
            Sport.Soccer => ["Peacock", "USA Network", "Paramount+", "FOX", "FS1", "Apple TV", "DAZN", "CBS"],
            Sport.Cricket => ["Willow", "ESPN+"],
            Sport.Rugby => ["Peacock", "CNBC", "ESPN+"],
            Sport.Tennis => ["Tennis Channel", "ESPN", "ESPN2", "ESPN+"],
            Sport.Racing => ["FOX", "FS1", "NBC", "USA Network", "Prime Video", "TNT"],
            Sport.Golf => ["CBS", "NBC", "Golf Channel", "ESPN+", "Peacock", "Paramount+"],
            _ => ["ESPN+", "ESPN", "Paramount+", "Netflix", "DAZN", "Prime Video"],
        };
        var random = Seeded(game.Id, "broadcasts");
        return networks.OrderBy(_ => random.Next()).Take(1 + random.Next(2)).ToList();
    }

    private static int OneOf(Random random, params int[] choices) => choices[random.Next(choices.Length)];

    private static string Text(int value) => value.ToString(CultureInfo.InvariantCulture);
}
