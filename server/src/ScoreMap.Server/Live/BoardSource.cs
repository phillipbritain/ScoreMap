using ScoreMap.Server.GameFeed;
using ScoreMap.Server.WatchLinks;

namespace ScoreMap.Server.Live;

/// <summary>
/// A running board's feed, game clock, starting polling, stream link source, and clock/mode readers.
/// Real scheduling time stays with the board, separate from the time its games run on.
/// </summary>
public sealed record BoardSource(
    IGameFeedProvider Feed,
    TimeProvider GameClock,
    PollingOptions Polling,
    IStreamLinkSource Streams,
    Func<BoardClock> ReadClock,
    Func<bool>? IsReal = null,
    Func<TimeSpan>? SlowStart = null)
{
    /// <summary>A <see cref="ReadClock"/> reader for a board running on real time.</summary>
    public static Func<BoardClock> RealTime(TimeProvider clock) => () =>
    {
        var now = clock.GetUtcNow();
        return new(now, now, 1);
    };
}
