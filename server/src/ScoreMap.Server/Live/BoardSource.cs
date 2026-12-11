using ScoreMap.Server.GameFeed;
using ScoreMap.Server.Scenarios;
using ScoreMap.Server.WatchLinks;

namespace ScoreMap.Server.Live;

/// <summary>
/// A running board's feed, game clock, starting polling, stream link source and optional scenario controls.
/// Real scheduling time stays with the board, separate from the time its games run on.
/// </summary>
public sealed record BoardSource(
    IGameFeedProvider Feed, TimeProvider GameClock, PollingOptions Polling, IStreamLinkSource Streams, ScenarioSwitcher? Controls);
