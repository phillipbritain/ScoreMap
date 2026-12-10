using ScoreMap.Server.GameFeed;
using ScoreMap.Server.Games;
using ScoreMap.Server.Scenarios;
using ScoreMap.Server.Sports.Shared;
using static ScoreMap.Server.Sports.Shared.ScenarioFabrication;

namespace ScoreMap.Server.Sports;

internal sealed class BasketballScenario(League league) : SportScenario(league)
{
    internal override SportPlay CreatePlay() => new CountdownPlay(League, BasketballScenarioFormat.For(League));

    protected override int UsualScore => 2;
    protected override string NoteText(Random random) => Pick(random, "Play-In Tournament", $"Conference Semifinals - Game {random.Next(1, 8)}", "Cup Knockout Round");

    protected override string ScoreText(int points, Random random) => points switch
    {
        1 => $"{Player(random)} makes free throw {Pick(random, "1 of 2", "2 of 2", "1 of 1")}",
        2 => $"{Player(random)} makes {Pick(random, $"{random.Next(2, 20)}-foot jumper", "driving layup", "dunk", "two point shot")} ({Player(random)} assists)",
        _ => $"{Player(random)} makes {random.Next(23, 30)}-foot three point jumper ({Player(random)} assists)",
    };

    internal override ProviderSituation? Situation(ProviderGame game)
    {
        var random = SituationRandom(game);
        return new ProviderSituation(Pick(random,
            $"{Player(random)} defensive rebound",
            $"{Player(random)} misses {random.Next(10, 27)}-foot jumper",
            $"{Player(random)} bad pass (stolen by {Player(random)})",
            $"{Player(random)} shooting foul"));
    }

    /* ───────── Event details ───────── */

    protected override string[] Networks => ["ESPN", "ABC", "TNT", "NBA TV", "ESPN2", "CBS", "NBC", "Peacock", "Prime Video"];
    protected override string[] Moments => ["throws down a huge dunk", "buries a deep three", "swats it away"];
    internal override bool HasLineScore => true;
    internal override bool HasGamePageTabs => true;
    internal override IReadOnlyList<GameDetailTab> Tabs(ProviderGame game, bool upcoming) => game.Contest is ProviderSides
        ? (upcoming
            ? [GameDetailTab.Gamecast, GameDetailTab.Watch]
            : [GameDetailTab.Gamecast, GameDetailTab.BoxScore, GameDetailTab.PeriodPlays, GameDetailTab.TeamStats, GameDetailTab.Watch])
        : base.Tabs(game, upcoming);
    protected override int NextScore(Random random) => OneOf(random, 2, 2, 2, 2, 3, 3, 1, 1);

    internal override BoxScoreSection[] BoxScore =>
    [
        new("Starters", ["G", "G", "F", "F", "C"], new("MIN", 22, 38), new("PTS", 4, 32), new("FG", 4, 20, BoxScoreShape.Made), new("3PT", 0, 9, BoxScoreShape.Made),
            new("FT", 0, 9, BoxScoreShape.Made), new("REB", 1, 12), new("AST", 0, 10), new("TO", 0, 4), new("STL", 0, 3), new("BLK", 0, 3), new("PF", 0, 5)),
        new("Bench", ["G", "F", "F", "C"], new("MIN", 6, 22), new("PTS", 0, 14), new("FG", 1, 8, BoxScoreShape.Made), new("3PT", 0, 4, BoxScoreShape.Made),
            new("FT", 0, 4, BoxScoreShape.Made), new("REB", 0, 6), new("AST", 0, 4), new("TO", 0, 2), new("STL", 0, 2), new("BLK", 0, 2), new("PF", 0, 4)),
    ];

    internal override LeaderCategory[] LeaderCategories => [new("Points", null, "PTS", "FG", "FT"), new("Rebounds", null, "REB"), new("Assists", null, "AST")];

    internal override TeamStat[] TeamStats =>
    [
        new("FG", 60, 90, TeamStatShape.Made), new("Field Goal %", 38, 55, TeamStatShape.Percent), new("3PT", 20, 40, TeamStatShape.Made),
        new("Three Point %", 28, 42, TeamStatShape.Percent), new("FT", 12, 28, TeamStatShape.Made), new("Free Throw %", 65, 88, TeamStatShape.Percent),
        new("Rebounds", 30, 52), new("Assists", 15, 30), new("Steals", 4, 12), new("Blocks", 2, 8), new("Turnovers", 8, 18), new("Fouls", 14, 24),
    ];

    /// <summary>A period's plays: its scores, with misses, rebounds, steals and fouls made up around them.</summary>
    private static readonly PeriodPlayStyle Plays = new(12, 10, null, (player, other, random) => random.Next(4) switch
        {
            0 => ($"{player} misses {random.Next(4, 27)}-foot jumper", null),
            1 => ($"{player} defensive rebound", null),
            2 => ($"{player} bad pass ({other} steals)", null),
            _ => ($"{player} personal foul", null),
        },
        (period, regulation) => period == regulation + 1 ? "OT" : $"OT{period - regulation}");

    internal override List<GamePlayGroup> PlayGroups(ProviderGame game, ProviderSides sides, int periods, List<ScoredPlay> scored) =>
        PeriodPlays(game, sides, periods, scored, Plays);
}
