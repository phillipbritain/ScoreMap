using ScoreMap.Server.GameFeed;
using ScoreMap.Server.Games;
using ScoreMap.Server.Scenarios;
using ScoreMap.Server.Sports.Shared;

namespace ScoreMap.Server.Sports;

internal sealed class RacingScenario(League league) : SportScenario(league)
{
    // Preserve the existing two-sided fill behavior; this does not add specialized fill support.
    internal override SportPlay CreatePlay() => new CountdownPlay(League, new(1.4, [(1, 1.0)], 6, null));

    /// <summary>Halfway: a race's laps say nothing without its length, which the game doesn't give.</summary>
    internal override double PeriodProgress(ProviderGame game) => 0.5;

    protected override string[] Networks => ["FOX", "FS1", "NBC", "USA Network", "Prime Video", "TNT"];
    protected override string[] Moments => ["makes a bold pass for the lead", "pulls off a quick pit stop", "survives a near miss"];
}
