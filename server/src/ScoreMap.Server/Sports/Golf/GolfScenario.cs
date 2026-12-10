using ScoreMap.Server.GameFeed;
using ScoreMap.Server.Games;
using ScoreMap.Server.Scenarios;
using ScoreMap.Server.Sports.Shared;

namespace ScoreMap.Server.Sports;

internal sealed class GolfScenario(League league) : SportScenario(league)
{
    protected override FieldPlay Field => GolfFieldPlay.Instance;

    // Preserve the existing two-sided fill behavior; this does not add specialized fill support.
    internal override SportPlay CreatePlay() => new CountdownPlay(League, new(1.4, [(1, 1.0)], 6, null));

    protected override string[] Networks => ["CBS", "NBC", "Golf Channel", "ESPN+", "Peacock", "Paramount+"];
    protected override string[] Moments => ["drains a long birdie putt", "holes out from the bunker", "eagles the par 5"];
}
