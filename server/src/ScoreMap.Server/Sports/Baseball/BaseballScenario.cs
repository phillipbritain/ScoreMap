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

    internal override ProviderSituation? Situation(ProviderGame game)
    {
        var random = SituationRandom(game);
        var (batting, fielding) = (game.Contest, game.Phase) switch
        {
            (ProviderSides sides, ProviderPeriodPhase.InningBottom) => (sides.Home.Abbreviation, sides.Away.Abbreviation),
            (ProviderSides sides, _) => (sides.Away.Abbreviation, sides.Home.Abbreviation),
            _ => ((string?)null, (string?)null),
        };
        return new ProviderSituation(
            Pick(random, $"{Player(random)} struck out swinging.", $"{Player(random)} grounded out to second.", $"{Player(random)} flied out to center.", $"{Player(random)} walked."),
            Balls: random.Next(4), Strikes: random.Next(3), Outs: random.Next(3),
            OnFirst: random.NextDouble() < 0.35, OnSecond: random.NextDouble() < 0.25, OnThird: random.NextDouble() < 0.15,
            Batter: Batter(random, batting), Pitcher: Pitcher(random, fielding));
    }

    private static readonly string[] Fielders = ["C", "1B", "2B", "3B", "SS", "LF", "CF", "RF", "DH"];

    /// <summary>A made-up batter and their game so far, in ESPN's terms ("1-3, HR").</summary>
    private static SituationPlayer Batter(Random random, string? team)
    {
        var atBats = random.Next(0, 5);
        var hits = random.Next(0, atBats + 1);
        var extra = hits > 0 ? Pick(random, "", "", ", 2B", ", HR", ", RBI", ", BB") : Pick(random, "", ", K", ", BB");
        return new SituationPlayer(Player(random), team, Pick(random, Fielders), null, $"{hits}-{atBats}{extra}");
    }

    /// <summary>A made-up pitcher and their game so far, in ESPN's terms ("5.1 IP, 2 ER, 6 H, 1 BB").</summary>
    private static SituationPlayer Pitcher(Random random, string? team) =>
        new(Player(random), team, Pick(random, "SP", "RP"), null,
            $"{random.Next(0, 8)}.{random.Next(0, 3)} IP, {random.Next(0, 5)} ER, {random.Next(0, 9)} H, {random.Next(0, 4)} BB");
}
