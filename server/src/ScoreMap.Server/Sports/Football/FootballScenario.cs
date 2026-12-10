using ScoreMap.Server.GameFeed;
using ScoreMap.Server.Games;
using ScoreMap.Server.Scenarios;
using ScoreMap.Server.Sports.Shared;
using static ScoreMap.Server.Sports.Shared.ScenarioFabrication;

namespace ScoreMap.Server.Sports;

internal sealed class FootballScenario(League league) : SportScenario(league)
{
    internal override SportPlay CreatePlay() => new CountdownPlay(League, new(3.5, [(7, 0.7), (3, 0.3)], 47, 3));

    protected override int UsualScore => 7;
    protected override string NoteText(Random random) => Pick(random, "Rivalry Week", "Homecoming", "Wild Card Playoffs", "International Series");
    protected override int PlayedGames(Random random) => random.Next(2, 13);

    protected override string ScoreText(int points, Random random) => points switch
    {
        3 => $"{Player(random)} {random.Next(20, 56)} Yd Field Goal",
        2 => $"{Player(random)} Safety",
        _ when random.Next(2) == 0 => $"{Player(random)} {random.Next(1, 40)} Yd Run ({Player(random)} Kick)",
        _ => $"{Player(random)} {random.Next(1, 60)} Yd pass from {Player(random)} ({Player(random)} Kick)",
    };

    /// <summary>The ends of the 1st and 3rd quarters: play carries on with the same team; halftime starts over with a kickoff.</summary>
    internal override bool KeepsPossessionThroughBreak(ProviderGame game) => game.Period is 1 or 3;

    /// <summary>
    /// The play under way; in the clock minute a touchdown was scored, the extra point after it, which has no down
    /// (as ESPN gives none then).
    /// </summary>
    internal override ProviderSituation? Situation(ProviderGame game)
    {
        var random = SituationRandom(game);
        if (JustScoredTouchdown(game))
            return new ProviderSituation($"{Player(random)} extra point is GOOD, Center-{Player(random)}, Holder-{Player(random)}.");
        var sides = game.Sides();
        var (offense, defense) = random.Next(2) == 0 ? (sides.Home, sides.Away) : (sides.Away, sides.Home);
        var down = random.Next(1, 5);
        var distance = down == 1 ? 10 : random.Next(1, 11);
        var yardLine = random.Next(1, 50);
        var side = random.Next(2) == 0 ? offense : defense;
        var lastPlay = Pick(random,
            $"{Player(random)} run for {random.Next(-2, 15)} yards",
            $"{Player(random)} pass short {Pick(random, "left", "middle", "right")} to {Player(random)} for {random.Next(1, 20)} yards",
            $"{Player(random)} pass incomplete deep {Pick(random, "left", "right")} to {Player(random)}");
        return new ProviderSituation(lastPlay, $"{Ordinal(down)} & {distance} at {side.Abbreviation} {yardLine}", offense.Abbreviation);
    }

    /// <summary>Whether the last score is a touchdown (its text ends with the kick after it) scored in the current clock minute of this period's play (not at a break).</summary>
    private static bool JustScoredTouchdown(ProviderGame game) =>
        game.LastScore is { } score && score.Text.EndsWith("Kick)", StringComparison.Ordinal)
        && score.Period == game.Period && score.Phase == game.Phase && ClockMinute(score.Clock) == ClockMinute(game.DisplayClock);

    private static string ClockMinute(string? clock) => (clock ?? "").Split(':')[0];
}
