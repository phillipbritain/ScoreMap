using ScoreMap.Server.GameFeed;
using ScoreMap.Server.Games;
using ScoreMap.Server.Scenarios;
using ScoreMap.Server.Sports.Shared;
using static ScoreMap.Server.Sports.Shared.ScenarioFabrication;

namespace ScoreMap.Server.Sports;

internal sealed class HockeyScenario(League league) : SportScenario(league)
{
    internal override SportPlay CreatePlay() => new CountdownPlay(League, new(3, [(1, 1.0)], 7, 1));

    protected override int UsualScore => 1;
    protected override string NoteText(Random random) => Pick(random, $"First Round - Game {random.Next(1, 8)}", "Outdoor Game", "Rivalry Night");
    protected override string Record(Random random, int played, int wins)
    {
        var overtime = random.Next((played - wins) / 3 + 1);
        return $"{wins}-{played - wins - overtime}-{overtime}";
    }
    protected override string ScoreText(int points, Random random) =>
        $"{Player(random)} Goal ({random.Next(1, 30)}) {Pick(random, "Wrist Shot", "Snap Shot", "Slap Shot", "Backhand", "Tip-In")}, assists: {Player(random)}";

    internal override ProviderSituation? Situation(ProviderGame game)
    {
        var random = SituationRandom(game);
        return new ProviderSituation(Pick(random,
            $"{Player(random)} won faceoff against {Player(random)}",
            $"Shot on goal by {Player(random)} saved by {Player(random)}",
            $"{Player(random)} hit {Player(random)}",
            $"Takeaway by {Player(random)}"));
    }

    /* ───────── Event details ───────── */

    protected override string[] Networks => ["ESPN", "TNT", "truTV", "NHL Network", "ESPN+", "Sportsnet", "Prime Video"];
    protected override string[] Moments => ["buries a one-timer", "robs a sure goal", "dangles through the defense"];
    internal override bool HasLineScore => true;
    internal override bool HasGamePageTabs => true;
    internal override IReadOnlyList<GameDetailTab> Tabs(ProviderGame game, bool upcoming) => game.Contest is ProviderSides
        ? (upcoming
            ? [GameDetailTab.Gamecast, GameDetailTab.Watch]
            : [GameDetailTab.Gamecast, GameDetailTab.BoxScore, GameDetailTab.PeriodPlays, GameDetailTab.TeamStats, GameDetailTab.Watch])
        : base.Tabs(game, upcoming);

    /// <summary>A goal, with its scorer and who assisted from the team's box score, as ESPN's feed writes it.</summary>
    protected override (string Text, GameScorer? Scorer) ScoringPlay(ProviderTeam team, int points, Random random)
    {
        var scorer = Scorer(team, random);
        return (GoalText(scorer, random), scorer);
    }

    /// <summary>
    /// A goal's scorer and up to two who assisted, skaters from the team's box score, each with a made-up
    /// season's count, as ESPN's feed gives them.
    /// </summary>
    private GameScorer Scorer(ProviderTeam team, Random random)
    {
        var skaters = Players(team, "Forwards").Concat(Players(team, "Defense")).Select(player => player.Name)
            .OrderBy(_ => random.Next()).ToList();
        int Season(string name, string what, int most) => Seeded(League.Key, $"{team.FullName} {name} {what}").Next(1, most);
        var assists = skaters.Skip(1).Take(random.Next(3)).Select(name => new GameAssist(name, Season(name, "assists", 40))).ToList();
        return new GameScorer(skaters[0], null, Season(skaters[0], "goals", 30), assists);
    }

    /// <summary>A goal as ESPN's feed writes it ("Ben Chiarot Goal (1) Tip-In, assists: J.T. Compher (5)").</summary>
    private static string GoalText(GameScorer scorer, Random random)
    {
        var shot = Pick(random, "Wrist Shot", "Snap Shot", "Slap Shot", "Backhand", "Tip-In", "Deflected");
        var assists = scorer.Assists.Count == 0 ? ", unassisted"
            : $", assists: {string.Join(", ", scorer.Assists.Select(assist => $"{assist.Name} ({assist.SeasonAssists})"))}";
        return $"{scorer.Name} Goal ({scorer.SeasonGoals}) {shot}{assists}";
    }

    internal override BoxScoreSection[] BoxScore =>
    [
        new("Forwards", ["C", "LW", "RW", "C", "LW", "RW"], new("G", 0, 2), new("A", 0, 2), new("+/-", -2, 2.9), new("S", 0, 6), new("BS", 0, 3),
            new("PIM", 0, 4), new("HT", 0, 5), new("TOI", 12, 22)),
        new("Defense", ["D", "D", "D", "D"], new("G", 0, 1.3), new("A", 0, 2), new("+/-", -2, 2.9), new("S", 0, 4), new("BS", 0, 5),
            new("PIM", 0, 4), new("HT", 0, 5), new("TOI", 16, 26)),
        new("Goalies", ["G"], new("SA", 18, 40), new("GA", 0, 4), new("SV", 16, 38), new("SV%", 0.88, 0.95, BoxScoreShape.Fraction)),
    ];

    // ESPN's NHL leaders are goals, assists and points; a scenario's box score has no points column, so it leads in the first two.
    internal override LeaderCategory[] LeaderCategories => [new("Goals", null, "G", "S"), new("Assists", null, "A")];

    /// <summary>Each side's goalie, the one in its box score, away first.</summary>
    internal override List<GameGoalie> Goalies(IReadOnlyList<GameStatTeam> stats, ProviderSides sides) =>
        new[] { sides.Away, sides.Home }.Select(team => stats.FirstOrDefault(each => each.Team == team.Abbreviation)?.Sections
                .FirstOrDefault(section => section.Name == "Goalies") is { Players: [var goalie, ..] } section
                ? new GameGoalie(team.Abbreviation, goalie.Name, null, Value(section, goalie, "SV"), Value(section, goalie, "SA"), Value(section, goalie, "SV%"))
                : null)
            .OfType<GameGoalie>().ToList();

    private static string? Value(GameStatSection section, GameStatPlayer player, string column) =>
        section.Columns.ToList().IndexOf(column) is >= 0 and var at ? player.Values[at] : null;

    internal override TeamStat[] TeamStats =>
    [
        new("Shots", 18, 40), new("Hits", 12, 35), new("Blocked Shots", 8, 22), new("Power Play Goals", 0, 2.4),
        new("Power Play Opportunities", 1, 5), new("Faceoffs Won", 20, 35), new("Penalty Minutes", 2, 14), new("Takeaways", 3, 10), new("Giveaways", 5, 15),
    ];

    /// <summary>A period's plays: its goals, with shots, penalties, hits and faceoffs made up around them.</summary>
    private static readonly PeriodPlayStyle Plays = new(20, 7, "Shot", (player, other, random) => random.Next(5) switch
        {
            0 => ($"{player} {Pick(random, "Wrist", "Snap", "Slap")} Shot saved", "Shot"),
            1 => ($"{player} shot missed {Pick(random, "wide", "high")}", "Shot"),
            2 => ($"{player} {Pick(random, "Hooking", "Tripping", "Slashing", "Interference")}", "Penalty"),
            3 => ($"{player} hit {other}", null),
            _ => ($"{player} won faceoff", null),
        },
        (period, regulation) => period == regulation + 2 ? "SO" : "OT");

    internal override List<GamePlayGroup> PlayGroups(ProviderGame game, ProviderSides sides, int periods, List<ScoredPlay> scored) =>
        PeriodPlays(game, sides, periods, scored, Plays);
}
