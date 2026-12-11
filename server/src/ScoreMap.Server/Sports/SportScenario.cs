using ScoreMap.Server.GameFeed;
using ScoreMap.Server.Games;
using ScoreMap.Server.Scenarios;
using ScoreMap.Server.Sports.Shared;

namespace ScoreMap.Server.Sports;

internal abstract partial class SportScenario(League league)
{
    protected League League { get; } = league;
    /// <summary>Play for this sport's two-sided games, written or made up.</summary>
    internal abstract SidesPlay CreatePlay();

    /// <summary>Initializes any sport-specific scenario play state on <paramref name="game"/>.</summary>
    internal virtual ProviderGame BeginPlay(ProviderGame game) => game;

    /// <summary>Updates any sport-specific scenario state after <paramref name="before"/> advances to <paramref name="after"/>.</summary>
    internal virtual ProviderGame AdvancePlay(ProviderGame before, ProviderGame after) => after;
}
