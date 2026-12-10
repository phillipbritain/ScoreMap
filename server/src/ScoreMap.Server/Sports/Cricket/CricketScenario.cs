using ScoreMap.Server.GameFeed;
using ScoreMap.Server.Games;
using ScoreMap.Server.Scenarios;
using ScoreMap.Server.Sports.Shared;
using static ScoreMap.Server.Sports.Shared.ScenarioFabrication;

namespace ScoreMap.Server.Sports;

/// <summary>
/// Cricket in a scenario has a note, but as live (ESPN gives none) no records or last score.
/// </summary>
internal sealed class CricketScenario(League league) : SportScenario(league)
{
    internal override SportPlay CreatePlay() => new CricketPlay(League);

    protected override string NoteText(Random random) => Pick(random, "Qualifier 1", "Eliminator", "Final");
    internal override ProviderTeam WithRecord(ProviderTeam team) => team;
    internal override bool HasPlayDetails => false;

    /// <summary>The batting side: the one whose innings has overs to it, as only the innings under way does.</summary>
    internal override string? Possession(ProviderGame game) =>
        new[] { game.Sides().Home, game.Sides().Away }.FirstOrDefault(team => team.Innings?.Overs is not null)?.Abbreviation;

    /* ───────── Event details ───────── */

    protected override string[] Networks => ["Willow", "ESPN+"];
    protected override string[] Moments => ["smashes a six over long-on", "takes a stunning catch", "bowls a beauty"];

    /// <summary>The sides bat in turn, so a running score of both says nothing.</summary>
    internal override bool HasRunningScore => false;

    // Its scoring plays are its wickets, ten at most, each with the runs before it.
    protected override int MostScoringPlays => 10;
    protected override int NextScore(Random random) => random.Next(5, 45);

    /// <summary>The innings a side's wicket fell in: the second for the side chasing a target.</summary>
    protected override int ScoringPeriod(ProviderGame game, ProviderTeam team, bool home, int periods, Random random) =>
        team.Innings?.Target is null ? 1 : 2;

    protected override (string Text, GameScorer? Scorer) ScoringPlay(ProviderTeam team, int points, Random random) =>
        ($"{Player(random)} c {Player(random)} b {Player(random)} {points}", null);

    protected override (string? Clock, ProviderPeriodPhase Phase) ScoringClock(int period, double elapsed, bool home, Random random) =>
        ($"{1 + (int)(elapsed * 19)}.{random.Next(6)} ov", ProviderPeriodPhase.Playing);

    internal override BoxScoreSection[] BoxScore =>
    [
        new("Batting", BoxScoreSection.NoPositions(6), new("R", 0, 75), new("B", 2, 55), new("4s", 0, 7), new("6s", 0, 4), new("SR", 80, 190, BoxScoreShape.Rate)),
        new("Bowling", BoxScoreSection.NoPositions(4), new("O", 1, 4), new("R", 12, 48), new("W", 0, 3), new("ECON", 6, 11, BoxScoreShape.Rate)),
    ];
}
