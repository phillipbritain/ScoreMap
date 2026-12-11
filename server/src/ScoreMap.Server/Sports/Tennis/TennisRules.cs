using ScoreMap.Server.GameFeed;
using ScoreMap.Server.Games;

using ScoreMap.Server.Sports.Shared;

namespace ScoreMap.Server.Sports;

internal sealed class TennisRules : SportRule
{
    internal static readonly TennisRules Instance = new();
    internal override string Name => "Tennis";
    // Best of three; the feed does not identify best-of-five matches.
    internal override SportUsual Usual { get; } = new(3, null);

    internal override IReadOnlyList<GameDetailTab> DetailTabs(bool upcoming, bool hasScoreline = false) => hasScoreline
        ? [GameDetailTab.Score, GameDetailTab.Stats, GameDetailTab.Watch]
        : [GameDetailTab.Stats, GameDetailTab.Watch];

    protected override string? ClockInPlay(ProviderGame game, League league, int period) =>
        Sets(game, period);

    protected override bool HotSides(ProviderGame game, ProviderSides sides, int period, League league) =>
        false;

    private static string Sets(ProviderGame game, int set)
    {
        if (game.Status == ProviderStatus.Final)
            return game.EarlyEnding?.Reason switch
            {
                EarlyEndingReason.Retired => "Ret.",
                EarlyEndingReason.Walkover => "W/O",
                _ => "Final",
            };
        return game.Sets.ElementAtOrDefault(set - 1) is { } games
            ? $"{ClockFormat.Ordinal(set)} set · {games.Home}–{games.Away}"
            : $"{ClockFormat.Ordinal(set)} set";
    }

    internal override GameScoreline? Scoreline(ProviderGame game)
    {
        if (game.Contest is not ProviderSides
            || (game.Sets.Count == 0 && game.EarlyEnding is null))
            return null;
        var ending = game.EarlyEnding?.Reason switch
        {
            EarlyEndingReason.Retired => "ret.",
            EarlyEndingReason.Walkover => "W/O",
            _ => null,
        };
        var sets = game.Sets.Select(Set).ToList();
        return new GameScoreline(sets, ending, game.EarlyEnding?.Winner);
    }

    /// <summary>A set, keeping only its loser's tiebreak points, so none while it's still being played.</summary>
    private static GameSet Set(ProviderSet set) => new(set.Home, set.Away,
        set.HomeWon == false ? set.HomeTiebreak : null,
        set.HomeWon == true ? set.AwayTiebreak : null,
        set.HomeWon);
}
