using ScoreMap.Server.Games;

namespace ScoreMap.Server.GameFeed;

/// <summary>
/// The swappable adapter to an outside source of live game data (ADR-0001).
/// Nothing outside an implementation knows the source's response shape.
/// </summary>
public interface IGameFeedProvider
{
    /// <summary>
    /// Fetches the current scoreboard for one league, by its provider key: every game that may be inside
    /// its pin window, each once. That includes games from the previous day that are still Live or recently
    /// Final, and games soon after the next midnight, so pins don't drop or reset at a day boundary.
    /// </summary>
    Task<IReadOnlyList<ProviderGame>> FetchScoreboardAsync(string leagueKey, CancellationToken cancellationToken);

    /// <summary>
    /// Fetches one league's Final games that started from <paramref name="from"/> up to (not including)
    /// <paramref name="to"/>, for Past events: a span of about a day, today's or an earlier one, however long ago
    /// the games finished.
    /// </summary>
    Task<IReadOnlyList<ProviderGame>> FetchFinalGamesAsync(
        string leagueKey, DateTimeOffset from, DateTimeOffset to, CancellationToken cancellationToken);

    /// <summary>Finds a single event, including one outside the current scoreboard.</summary>
    Task<ProviderGame?> FindEventAsync(string leagueKey, string id, string? parentId, CancellationToken cancellationToken);

    /// <summary>Fetches the details of a selected event. Null signals a temporary feed failure.</summary>
    Task<GameDetails?> FetchGameDetailsAsync(League league, string id, CancellationToken cancellationToken) =>
        Task.FromResult<GameDetails?>(GameDetails.Empty);

    /// <summary>
    /// Fetches the games the source picks as its most important right now, across every sport (ESPN's
    /// Top Events), by game id. It may list games in leagues ScoreMap doesn't show.
    /// </summary>
    Task<IReadOnlySet<string>> FetchTopEventsAsync(CancellationToken cancellationToken);
}
