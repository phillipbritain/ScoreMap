using System.Globalization;
using ScoreMap.Server.GameFeed;
using ScoreMap.Server.Games;
using ScoreMap.Server.Scenarios;
using ScoreMap.Server.Sports.Shared;
using static ScoreMap.Server.Sports.Shared.ScenarioFabrication;

namespace ScoreMap.Server.Sports;

internal sealed class SoccerScenario(League league) : SportScenario(league)
{
    internal override SportPlay CreatePlay() => new MinutePlay(League, new(1.4, [(1, 1.0)], 6, null));

    protected override string NoteText(Random random) => Pick(random, "1st Leg", $"2nd Leg - Aggregate {random.Next(4)}-{random.Next(4)}", "Derby");
    protected override int PlayedGames(Random random) => random.Next(3, 30);
    protected override string Record(Random random, int played, int wins)
    {
        var draws = random.Next(played - wins + 1);
        return $"{wins}-{draws}-{played - wins - draws}";
    }

    internal override int Minute(ProviderGame game) => MinuteEvents.At(game, League);

    internal override (ProviderScoringPlay? LastScore, IReadOnlyList<ProviderKeyEvent> KeyEvents) Events(ProviderGame game, ScenarioSeen? seen, int minute)
    {
        var events = seen?.KeyEvents.ToList() ?? [];
        var from = seen?.Minute ?? 0;
        var sides = game.Sides();
        var (home, away) = (sides.Home.Score ?? 0, sides.Away.Score ?? 0);
        var goals = new List<(int Minute, ProviderTeam Team)>();
        void GoalsFor(ProviderTeam team, int had, int has)
        {
            for (var goal = had + 1; goal <= has; goal++)
                goals.Add((seen is null ? Seeded(game.Id, $"{team.Abbreviation} {goal}").Next(1, Math.Max(2, minute)) : minute, team));
        }
        GoalsFor(sides.Home, seen?.Home ?? 0, home);
        GoalsFor(sides.Away, seen?.Away ?? 0, away);
        foreach (var (at, team) in goals)
        {
            var random = Seeded(game.Id, $"goal {team.Abbreviation} {at}");
            var kind = random.NextDouble() switch { < 0.1 => KeyEventKind.PenaltyGoal, < 0.13 => KeyEventKind.OwnGoal, _ => KeyEventKind.Goal };
            events.Add(new ProviderKeyEvent(kind, team.Abbreviation, Player(random), $"{at}'"));
        }
        MinuteEvents.Cards(events, game, from, minute, chance: 0.035, redChance: 0.003);
        return MinuteEvents.InOrder(events, kind => kind switch { KeyEventKind.PenaltyGoal => "Penalty", KeyEventKind.OwnGoal => "Own goal", _ => "Goal" });
    }

    /* ───────── Event details ───────── */

    private const int Half = 45;

    protected override string[] Networks => ["Peacock", "USA Network", "Paramount+", "FOX", "FS1", "Apple TV", "DAZN", "CBS"];
    protected override string[] Moments => ["curls one into the top corner", "makes a stunning save", "slots home a penalty"];
    internal override bool HasGamePageTabs => true;
    internal override IReadOnlyList<GameDetailTab> Tabs(ProviderGame game, bool upcoming) => game.Contest is ProviderSides
        ? (upcoming
            ? [GameDetailTab.Gamecast, GameDetailTab.Watch]
            : [GameDetailTab.Gamecast, GameDetailTab.TeamStats, GameDetailTab.PlayerStats, GameDetailTab.Commentary, GameDetailTab.Watch])
        : base.Tabs(game, upcoming);
    internal override double? ElapsedNow(ProviderGame game) => ElapsedInHalf(game, Half);

    protected override (string? Clock, ProviderPeriodPhase Phase) ScoringClock(int period, double elapsed, bool home, Random random) =>
        MinuteClock(Half, period, elapsed);

    protected override (string Text, GameScorer? Scorer) ScoringPlay(ProviderTeam team, int points, Random random) =>
        ($"{Player(random)} Goal - {Pick(random, "Right Footed Shot", "Left Footed Shot", "Header", "Penalty")}, assisted by {Player(random)}", null);

    // Its Player Stats, the same players as its lineups.
    internal override BoxScoreSection[] BoxScore =>
    [
        new("Goalkeepers", ["G"], new("SV", 0, 7), new("GA", 0, 3), new("YC", 0, 1.2), new("RC", 0, 1.05)),
        new("Outfield Players", ["D", "D", "D", "D", "M", "M", "M", "F", "F", "F", "M", "F"], new("G", 0, 1.4), new("A", 0, 1.4), new("SHOT", 0, 5),
            new("SOG", 0, 3), new("FC", 0, 3), new("FA", 0, 3), new("OF", 0, 2), new("YC", 0, 1.2), new("RC", 0, 1.03)),
    ];

    internal override LeaderCategory[] LeaderCategories =>
        [new("Total Shots", "Outfield Players", "SHOT", "SOG"), new("Fouls Committed", "Outfield Players", "FC")];

    internal override TeamStat[] TeamStats =>
    [
        new("Possession", 38, 62, TeamStatShape.Share), new("SHOTS", 5, 20), new("ON GOAL", 1, 8), new("Corner Kicks", 1, 9), new("Fouls", 6, 16),
        new("Yellow Cards", 0, 4), new("Offsides", 0, 4), new("Saves", 0, 6),
    ];

    /// <summary>
    /// The commentary up to the minute: the halves' starts and ends, its goals and cards (its key events
    /// where it has them), and fouls, corners and chances made up between.
    /// </summary>
    internal override List<GameCommentary> Commentary(ProviderGame game, ProviderSides sides, List<ScoredPlay> scored)
    {
        var final = game.Status == ProviderStatus.Final;
        var now = final ? 95 : MinuteOf(game.DisplayClock) ?? 45;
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
            foreach (var key in game.KeyEvents.OrderBy(key => MinuteOf(key.Clock) ?? 0))
            {
                var minute = MinuteOf(key.Clock) ?? 0;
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
                lines.Add((MinuteOf(play.Clock) ?? 0, new GameCommentary(play.Clock, Goal(MinuteOf(play.Clock) ?? 0, play.Home, play.Text), "Goal")));
        }
        var random = Seeded(game.Id, "commentary");
        for (var minute = 3; minute < Math.Min(now, 90); minute += random.Next(3, 9))
        {
            var home2 = random.Next(2) == 0;
            var team = home2 ? sides.Home : sides.Away;
            var player = Roster(League, team.FullName, 13)[random.Next(13)];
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

    /// <summary>A minute clock's minute ("67'", "45'+2'" is 45.2); null for none.</summary>
    private static double? MinuteOf(string? clock)
    {
        if (string.IsNullOrEmpty(clock))
            return null;
        var parts = clock.Replace("'", "", StringComparison.Ordinal).Split('+');
        return int.TryParse(parts[0], CultureInfo.InvariantCulture, out var minute)
            ? minute + (parts.Length > 1 && int.TryParse(parts[1], CultureInfo.InvariantCulture, out var added) ? added / 10.0 : 0)
            : null;
    }
}
