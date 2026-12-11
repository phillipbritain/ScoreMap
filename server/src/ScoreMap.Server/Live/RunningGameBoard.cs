using Microsoft.AspNetCore.SignalR;
using Microsoft.Extensions.Options;
using ScoreMap.Server.Games;
using ScoreMap.Server.Hubs;
using ScoreMap.Server.Sports;
using ScoreMap.Server.Venues;

namespace ScoreMap.Server.Live;

/// <summary>
/// One running game board: owns its games, viewers, fetch generations and ordered delivery.
/// Joining sends a snapshot before subscribing to changes; changing source retires old work before
/// publishing the new source and clock. External fetches and venue lookups never hold its gate.
/// </summary>
public sealed partial class RunningGameBoard : BackgroundService
{
    /// <summary>
    /// An Upcoming game is sent this long before its start, so browsers can fill a globe with few games
    /// on with the soonest to start (ADR-0029); a browser shows one sooner only then.
    /// </summary>
    public static readonly TimeSpan UpcomingWindow = TimeSpan.FromHours(6);

    /// <summary>A Final game keeps its pin this long after its end (ADR-0021).</summary>
    public static readonly TimeSpan FinalWindow = TimeSpan.FromMinutes(5);

    private readonly BoardState _board;
    private readonly BrowserConnections _connections;
    private readonly IHubContext<GamesHub> _hub;
    private readonly TimeProvider _clock;
    private readonly ILogger<RunningGameBoard> _logger;
    private readonly Func<BoardClock> _readClock;
    private readonly Func<bool> _isReal;
    private readonly Func<TimeSpan> _slowStart;
    private readonly bool _demo;
    private TimeSpan _liveInterval;
    private TimeSpan _quietInterval;

    public RunningGameBoard(
        BoardSource source, VenueLocator venues, VenuePhotos photos,
        IOptions<List<League>> leagues, TimeProvider clock,
        IHubContext<GamesHub> hub, ILogger<RunningGameBoard> logger)
        : this(new BoardState(source.Feed, venues, photos, source.Streams, leagues, source.GameClock),
            new BrowserConnections(GamesHub.RealGamesGroup), hub, clock,
            source.Polling, logger, source.ReadClock, source.IsReal ?? (() => true),
            source.SlowStart ?? (() => TimeSpan.Zero))
    { }

    private RunningGameBoard(
        BoardState board, BrowserConnections connections, IHubContext<GamesHub> hub, TimeProvider clock,
        PollingOptions polling, ILogger<RunningGameBoard> logger,
        Func<BoardClock> readClock, Func<bool> isReal, Func<TimeSpan> slowStart, bool demo = false)
    {
        _board = board;
        _connections = connections;
        _hub = hub;
        _clock = clock;
        _liveInterval = polling.LiveInterval;
        _quietInterval = polling.QuietInterval;
        _logger = logger;
        _readClock = readClock;
        _isReal = isReal;
        _slowStart = slowStart;
        _demo = demo;
    }

    // Demo creation belongs here too: callers supply a source and explicit dependencies, never mutable board state.
    internal static RunningGameBoard CreateDemo(
        BoardSource source, string group, VenueLocator venues, VenuePhotos photos,
        IOptions<List<League>> leagues, TimeProvider clock,
        IHubContext<GamesHub> hub, ILogger<RunningGameBoard> logger) =>
        new(new BoardState(source.Feed, venues, photos, source.Streams, leagues, source.GameClock),
            new BrowserConnections(group), hub, clock, source.Polling, logger,
            source.ReadClock, () => false, () => TimeSpan.Zero, demo: true);

    /// <summary>A published immutable snapshot, safe to read while leagues update.</summary>
    public IReadOnlyList<Game> Games => _board.Games;
    public IReadOnlyList<League> Leagues => _board.Leagues;

    /// <summary>Whether the board is a demo's (see <see cref="Scenarios.DemoBoard"/>).</summary>
    public bool IsDemo => _demo;

    /// <summary>Whether the board's events are real ones: not a demo's, nor a scenario's in their place.</summary>
    public bool IsRealGameBoard => !_demo && _isReal();

    /// <summary>
    /// The details of event <paramref name="id"/> in <paramref name="league"/>, for the event panel: with the
    /// viewer's <paramref name="day"/>, one of that day's Past events, else one of the board's own. Found
    /// neither way, or with the feed failing, it is looked up by its <paramref name="eventLink"/>, under the
    /// same day; a Disrupted event's details are not.
    /// </summary>
    public async Task<(DetailsLookup Lookup, GameDetails? Details)> FetchDetailsAsync(
        League league, string id, ViewerDay? day, string? eventLink, CancellationToken cancellationToken)
    {
        var found = day is { } span
            ? await FetchPastGameDetailsAsync(league, id, span.From, span.To, cancellationToken)
            : await FetchGameDetailsAsync(league, id, cancellationToken);
        if (found.Lookup != DetailsLookup.Found && eventLink is not null)
            found = await FetchLinkedGameDetailsAsync(league, id, eventLink, day, cancellationToken);
        return found;
    }

    /// <summary>The details of one of the board's own events from its feed.</summary>
    private async Task<(DetailsLookup Lookup, GameDetails? Details)> FetchGameDetailsAsync(
        League league, string id, CancellationToken cancellationToken)
    {
        if (Games.FirstOrDefault(game => game.Id == id && game.League == league.Name) is not { } game)
            return (DetailsLookup.NotOnBoard, null);
        var details = await _board.FetchGameDetailsAsync(league, id, cancellationToken);
        return details is null ? (DetailsLookup.FeedFailed, null) : (DetailsLookup.Found, SportRules.For(league.Sport).WithScorelineTabs(details, game.Scoreline is not null));
    }

    /// <summary>How long each viewer waits before joining, in real time.</summary>
    public TimeSpan SlowStart => _slowStart();

    public bool IsWatching(string connectionId) => _connections.IsConnected(connectionId);
    public void Leave(string connectionId) => _connections.Disconnected(connectionId);

    /// <summary>
    /// Reconfigures the board's source under its gate: retires the active fetch generation, applies
    /// <paramref name="apply"/> to update polling and produce a result, optionally broadcasts to current
    /// viewers, and publishes the updated <see cref="BoardClock"/> before releasing the gate.
    /// </summary>
    public async Task<T> ReconfigureAsync<T>(
        Func<(PollingOptions Polling, T Result)> apply,
        Func<IClientProxy, T, CancellationToken, Task>? notify,
        CancellationToken cancellationToken)
    {
        await _lock.WaitAsync(cancellationToken);
        try
        {
            RetireGeneration();
            var (polling, result) = apply();
            SetPolling(polling);
            var viewers = _hub.Clients.Group(_connections.Group);
            if (notify is not null)
                await notify(viewers, result, cancellationToken);
            await viewers.SendAsync(GamesHub.BoardClockMessage, Clock(), cancellationToken);
            return result;
        }
        finally { _lock.Release(); }
    }

    /// <summary>Reads source state serialized with <see cref="ReconfigureAsync{T}"/>.</summary>
    public async Task<T> ReadUnderGateAsync<T>(Func<T> read, CancellationToken cancellationToken)
    {
        await _lock.WaitAsync(cancellationToken);
        try { return read(); }
        finally { _lock.Release(); }
    }

    /// <summary>The board's clock as browsers are sent it (see <see cref="BoardSource.ReadClock"/>).</summary>
    private BoardClock Clock() => _readClock();

    private void SetPolling(PollingOptions polling) =>
        (_liveInterval, _quietInterval) = (polling.LiveInterval, polling.QuietInterval);

    /// <summary>
    /// Sends a snapshot, subscribes to ordered changes and counts the viewer, as one hand-off.
    /// Waits at most 5 s for the league scoreboards a join had to fetch afresh (the board idle or cold,
    /// so without them the snapshot would be empty or out of date), then at most 250 ms for any other
    /// fresh dependency results, before sending the current games.
    /// </summary>
    public async Task JoinAsync(string connectionId, CancellationToken cancellationToken)
    {
        await _lock.WaitAsync(cancellationToken);
        _joining++;
        var joined = false;
        try
        {
            try { ScheduleDue(catchingUp: true); }
            finally { _lock.Release(); }
            await WaitForWorkAsync(() => _catchingUp, CatchUpBudget, cancellationToken);
            await WaitForWorkAsync(() => _work, SnapshotFreshnessBudget, cancellationToken);

            await _lock.WaitAsync(cancellationToken);
            try
            {
                var viewer = _hub.Clients.Client(connectionId);
                await viewer.SendAsync(GamesHub.SnapshotMessage, Games, cancellationToken);
                await viewer.SendAsync(GamesHub.BoardClockMessage, Clock(), cancellationToken);
                await _hub.Groups.AddToGroupAsync(connectionId, _connections.Group, cancellationToken);
                cancellationToken.ThrowIfCancellationRequested();
                _connections.Connected(connectionId);
                joined = true;
            }
            finally { _lock.Release(); }
        }
        finally
        {
            if (!joined)
            {
                // A failed group add may have taken effect before throwing or observing cancellation.
                try { await _hub.Groups.RemoveFromGroupAsync(connectionId, _connections.Group, CancellationToken.None); }
                catch (Exception e) { _logger.LogWarning(e, "Could not remove a failed viewer from the delivery group"); }
                _connections.Disconnected(connectionId);
            }
            await _lock.WaitAsync(CancellationToken.None);
            try
            {
                _joining--;
                if (!joined && _joining == 0 && !_connections.HasAnyConnected)
                    RetireGeneration();
            }
            finally { _lock.Release(); }
        }
    }

    private sealed class BrowserConnections(string group)
    {
        /// <summary>The delivery group for this board's viewers.</summary>
        public string Group { get; } = group;

        private readonly HashSet<string> _ids = [];
        private TaskCompletionSource _anyConnected = NewSignal();

        public void Connected(string connectionId)
        {
            lock (_ids)
            {
                if (_ids.Add(connectionId) && _ids.Count == 1)
                    _anyConnected.TrySetResult();
            }
        }

        public void Disconnected(string connectionId)
        {
            lock (_ids)
            {
                if (_ids.Remove(connectionId) && _ids.Count == 0)
                    _anyConnected = NewSignal();
            }
        }

        /// <summary>
        /// Whether a browser is counted as connected: from after its snapshot and group membership
        /// until it leaves.
        /// </summary>
        public bool IsConnected(string connectionId)
        {
            lock (_ids)
                return _ids.Contains(connectionId);
        }

        public bool HasAnyConnected
        {
            get { lock (_ids) return _ids.Count > 0; }
        }

        /// <summary>Completes as soon as at least one browser is connected.</summary>
        public Task WhenAnyConnectedAsync(CancellationToken cancellationToken)
        {
            lock (_ids)
                return _anyConnected.Task.WaitAsync(cancellationToken);
        }

        private static TaskCompletionSource NewSignal() => new(TaskCreationOptions.RunContinuationsAsynchronously);
    }
}

/// <summary>How looking up a game's details on a board went.</summary>
public enum DetailsLookup
{
    Found,
    NotOnBoard,
    FeedFailed,
}
