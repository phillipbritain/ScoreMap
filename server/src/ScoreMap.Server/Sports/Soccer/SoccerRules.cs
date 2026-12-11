using ScoreMap.Server.GameFeed;
using ScoreMap.Server.Games;

using ScoreMap.Server.Sports.Shared;

namespace ScoreMap.Server.Sports;

internal sealed class SoccerRules : SportRule
{
    internal static readonly SoccerRules Instance = new();
    internal override string Name => "Soccer";
    internal override SportUsual Usual { get; } = new(2, 45);
    internal override bool HasGamePageTabs => true;

    internal override IReadOnlyList<GameDetailTab> DetailTabs(bool upcoming, bool hasScoreline = false) => upcoming
        ? [GameDetailTab.Gamecast, GameDetailTab.Watch]
        : [GameDetailTab.Gamecast, GameDetailTab.TeamStats, GameDetailTab.PlayerStats, GameDetailTab.Commentary, GameDetailTab.Watch];

    protected override string? ClockInPlay(ProviderGame game, League league, int period) =>
        ClockFormat.Halves(game, period, league.Regulation);

    protected override bool HotSides(ProviderGame game, ProviderSides sides, int period, League league) =>
        Soccer(game, sides, period, league.Regulation);

    private static bool Soccer(ProviderGame game, ProviderSides sides, int period, int regulation)
    {
        if (game.Phase == ProviderPeriodPhase.Shootout)
            return true;
        if (HotFinish.Margin(sides) is not (0 or 1) || HotFinish.Minute(game.DisplayClock) is not { } minute)
            return false;
        return period == regulation ? minute >= 85 : period > regulation && minute >= 115;
    }
}
