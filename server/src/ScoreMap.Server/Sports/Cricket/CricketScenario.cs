using ScoreMap.Server.GameFeed;
using ScoreMap.Server.Games;
using ScoreMap.Server.Scenarios;
using ScoreMap.Server.Sports.Shared;

namespace ScoreMap.Server.Sports;

/// <summary>
/// Cricket in a scenario has a note, but as live (ESPN gives none) no records or last score.
/// </summary>
internal sealed class CricketScenario(League league) : SportScenario(league)
{
    internal override SportPlay CreatePlay() => new CricketPlay(League);

    protected override string NoteText(Random random) => LegacyScenarioDetails.QualifierNote(random);
    internal override ProviderTeam WithRecord(ProviderTeam team) => team;
    internal override bool HasPlayDetails => false;

    /// <summary>The batting side: the one whose innings has overs to it, as only the innings under way does.</summary>
    internal override string? Possession(ProviderGame game) =>
        new[] { game.Sides().Home, game.Sides().Away }.FirstOrDefault(team => team.Innings?.Overs is not null)?.Abbreviation;
}
