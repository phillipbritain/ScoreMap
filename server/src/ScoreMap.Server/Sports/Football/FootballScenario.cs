using ScoreMap.Server.GameFeed;
using ScoreMap.Server.Games;
using ScoreMap.Server.Scenarios;
using ScoreMap.Server.Sports.Shared;
using static ScoreMap.Server.Sports.Shared.ScenarioFabrication;

namespace ScoreMap.Server.Sports;

internal sealed class FootballScenario(League league) : SportScenario(league)
{
    internal override SportPlay CreatePlay() => new CountdownPlay(League, new(3.5, [(7, 0.7), (3, 0.3)], 47, 3));

    protected override string NoteText(Random random) => Pick(random, "Rivalry Week", "Homecoming", "Wild Card Playoffs", "International Series");
    protected override int PlayedGames(Random random) => random.Next(2, 13);

    internal override (ProviderScoringPlay? LastScore, IReadOnlyList<ProviderKeyEvent> KeyEvents) Events(
        ProviderGame game, ScenarioSeen? seen, int minute) => (FootballScoring.For(League, game).LastOrDefault()?.Play, []);

    /// <summary>The ends of the 1st and 3rd quarters: play carries on with the same team; halftime starts over with a kickoff.</summary>
    internal override bool KeepsPossessionThroughBreak(ProviderGame game) => game.Period is 1 or 3;

    internal override ProviderSituation? Situation(ProviderGame game) => FootballReplay.At(League, game).Situation;
}
