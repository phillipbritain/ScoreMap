using ScoreMap.Server.GameFeed;
using ScoreMap.Server.Games;
using ScoreMap.Server.Scenarios;
using ScoreMap.Server.Sports.Shared;

namespace ScoreMap.Server.Sports;

internal sealed class MmaScenario(League league) : SportScenario(league)
{
    // Preserve the existing two-sided fill behavior; this does not add specialized fill support.
    internal override SportPlay CreatePlay() => new CountdownPlay(League, new(1.4, [(1, 1.0)], 6, null));

    protected override string[] Networks => ["ESPN+", "ESPN", "Paramount+", "Netflix", "DAZN", "Prime Video"];
    protected override string[] Moments => ["lands a huge right hand", "locks in a tight choke", "scores a big takedown"];
}
