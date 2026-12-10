using ScoreMap.Server.GameFeed;
using ScoreMap.Server.Games;
using ScoreMap.Server.Scenarios;
using ScoreMap.Server.Sports.Shared;
using static ScoreMap.Server.Sports.Shared.ScenarioFabrication;

namespace ScoreMap.Server.Sports;

internal sealed class BaseballScenario(League league) : SportScenario(league)
{
    internal override SportPlay CreatePlay() => new BaseballPlay(League, new(3, [(1, 0.65), (2, 0.25), (3, 0.08), (4, 0.02)], 11, 1));

    protected override int UsualScore => 1;
    protected override string NoteText(Random random) => Pick(random, $"Division Series - Game {random.Next(1, 6)}", "Doubleheader - Game 2", "Inclement Weather - Makeup date");
    protected override int PlayedGames(Random random) => random.Next(20, 150);

    protected override string ScoreText(int runs, Random random) => runs switch
    {
        1 when random.Next(3) == 0 => $"{Player(random)} homered to {Pick(random, "left", "center", "right")} ({random.Next(340, 460)} feet).",
        1 => $"{Player(random)} {Pick(random, "singled", "doubled", "hit a sacrifice fly")} to {Pick(random, "left", "center", "right")}, {Player(random)} scored.",
        4 => $"{Player(random)} hit a grand slam to {Pick(random, "left", "center", "right")} ({random.Next(360, 460)} feet).",
        _ => $"{Player(random)} {Pick(random, "doubled", "tripled", "homered")} to {Pick(random, "left", "center", "right")}, {runs} runs scored.",
    };
    protected override ProviderPeriodPhase ScorePhase(ProviderGame game) => game.Phase;
    protected override string? ScoreClock(ProviderGame game) => null;

    /// <summary>The at-bat under way; none between innings ("Mid 7th", "End 7th"), when nobody's at bat.</summary>
    internal override ProviderSituation? Situation(ProviderGame game)
    {
        if (game.Phase is ProviderPeriodPhase.InningMiddle or ProviderPeriodPhase.InningEnd)
            return null;
        var random = SituationRandom(game);
        var (batting, fielding) = (game.Contest, game.Phase) switch
        {
            (ProviderSides sides, ProviderPeriodPhase.InningBottom) => (sides.Home, sides.Away),
            (ProviderSides sides, _) => (sides.Away, sides.Home),
            _ => ((ProviderTeam?)null, (ProviderTeam?)null),
        };
        var inning = game.Period ?? 1;
        return new ProviderSituation(
            Pick(random, $"{Player(random)} struck out swinging.", $"{Player(random)} grounded out to second.", $"{Player(random)} flied out to center.", $"{Player(random)} walked."),
            Balls: random.Next(4), Strikes: random.Next(3), Outs: random.Next(3),
            OnFirst: random.NextDouble() < 0.35, OnSecond: random.NextDouble() < 0.25, OnThird: random.NextDouble() < 0.15,
            Batter: AtBat(batting, "Hitting", random, inning), Pitcher: AtBat(fielding, "Pitching", random, inning));
    }

    /// <summary>
    /// The batter and pitcher, from the sides' box scores (<see cref="ScenarioGameDetails.Players"/>), so the
    /// Box Score tab has their lines: a hitter from the order, and the starter through the 6th, a reliever after;
    /// a batter with a made-up season's home runs and runs batted in.
    /// </summary>
    private SituationPlayer? AtBat(ProviderTeam? team, string section, Random random, int inning)
    {
        if (team is null)
            return null;
        var players = ScenarioGameDetails.Players(League, team, section);
        if (players.Count == 0)
            return null;
        var (name, position) = section == "Pitching"
            ? players[inning <= 6 ? 0 : 1 + random.Next(players.Count - 1)]
            : players[random.Next(players.Count)];
        var player = new SituationPlayer(name, team.Abbreviation, position, null, null) { ShortName = name };
        if (section == "Pitching")
            return player;
        // The season's home runs and runs batted in, the same in each of the player's games; the box score has their average.
        var season = Seeded(League.Key, $"{team.FullName} {name} season");
        var homeRuns = season.Next(0, 36);
        return player with { Season = new SeasonBatting(null, $"{homeRuns}", $"{homeRuns * 2 + season.Next(5, 40)}") };
    }
}
