using Microsoft.AspNetCore.SignalR;
using Microsoft.Extensions.Options;
using ScoreMap.Server.Games;
using ScoreMap.Server.Hubs;
using ScoreMap.Server.Live;
using ScoreMap.Server.Venues;

namespace ScoreMap.Server.Scenarios;

/// <summary>
/// The demo board (ADR-0019): the worldwide scenario's games, beside the real game board, shared by
/// every browser that opens a demo, on the live site and on local runs alike. It plays at Normal on
/// its own scenario clock, apart from the pill's, and nothing can pause, speed up, reset or switch it.
/// It starts when the first demo viewer joins, and stops <see cref="StopsAfter"/> after the last
/// leaves, so the next one starts it afresh from the scenario's start (its seed and its clock).
/// </summary>
public sealed class DemoBoard(
    ScenarioLibrary library,
    VenueLocator venues,
    VenuePhotos photos,
    IOptions<List<League>> leagues,
    TimeProvider realTime,
    IHubContext<GamesHub> hub,
    ILogger<RunningGameBoard> boardLogger,
    ILogger<DemoBoard> logger) : IAsyncDisposable
{
    /// <summary>The scenario a demo shows.</summary>
    public const string Scenario = "worldwide";

    /// <summary>How long the demo board keeps running after its last viewer leaves, for one who comes back.</summary>
    public static readonly TimeSpan StopsAfter = TimeSpan.FromMinutes(1);

    private readonly Lock _lock = new();
    // Every demo browser from when it joins, before its snapshot, which the running board's
    // connections count only from after it: so a browser still connecting keeps the board running.
    private readonly HashSet<string> _viewers = [];
    private RunningGameBoard? _running;
    // While nobody watches: when the running board stops, and the wait for then.
    private DateTimeOffset? _stopsAt;
    private CancellationTokenSource? _stopping;
    private int _runs;

    /// <summary>The demo board's games now, or none while it isn't running.</summary>
    public IReadOnlyList<Game> Games
    {
        get
        {
            lock (_lock)
                return _running?.Games ?? [];
        }
    }

    /// <summary>The running demo board, or null while it isn't running.</summary>
    public RunningGameBoard? Running
    {
        get
        {
            lock (_lock)
                return _running;
        }
    }

    /// <summary>
    /// Whether a browser is counted as watching the demo: from just after the hub sends its snapshot
    /// until it leaves.
    /// </summary>
    public bool IsWatching(string connectionId)
    {
        lock (_lock)
            return _running?.IsWatching(connectionId) == true;
    }

    /// <summary>
    /// Counts <paramref name="connectionId"/> as watching the demo, starting the demo board if it isn't
    /// running (or was due to stop), and returns it. Call <see cref="Leave"/> when the browser leaves,
    /// whether or not it got as far as its snapshot.
    /// </summary>
    public RunningGameBoard Join(string connectionId)
    {
        RunningGameBoard? stopped = null;
        try
        {
            lock (_lock)
            {
                if (_running is not null && _stopsAt <= realTime.GetUtcNow())
                    (stopped, _running) = (_running, null);
                CancelStop();
                _running ??= Start();
                _viewers.Add(connectionId);
                return _running;
            }
        }
        finally
        {
            // Even when starting afresh failed (say, a bad scenario file), so the old board's poller stops.
            if (stopped is not null)
                _ = StopAsync(stopped);
        }
    }

    /// <summary>
    /// Counts <paramref name="connectionId"/> as gone from the demo; after the last viewer leaves, the
    /// demo board stops <see cref="StopsAfter"/> later, unless another joins first.
    /// </summary>
    public void Leave(string connectionId)
    {
        lock (_lock)
        {
            if (!_viewers.Remove(connectionId))
                return;
            _running?.Leave(connectionId);
            if (_viewers.Count > 0 || _running is null)
                return;
            _stopsAt = realTime.GetUtcNow() + StopsAfter;
            _stopping = new CancellationTokenSource();
            _ = StopLaterAsync(_running, _stopping.Token);
        }
    }

    private RunningGameBoard Start()
    {
        var clock = new ScenarioClock(realTime, Speed.Normal);
        var feed = library.Start(library.Read(Scenario), clock);
        var source = new BoardSource(
            feed, clock, ScenarioSwitcher.ScenarioPolling(Speed.Normal), ScenarioLinks.StreamSource,
            () => { var a = clock.Anchor; return new(a.At, a.Reads, clock.Speed.Times); },
            IsReal: () => false);
        // A fresh group prevents late delivery from a stopped run reaching the next one's viewers.
        var board = RunningGameBoard.CreateDemo(source, $"demo-{++_runs}", venues, photos, leagues, realTime, hub, boardLogger);
        _ = board.StartAsync(CancellationToken.None);
        logger.LogInformation("Started the demo board");
        return board;
    }

    private void CancelStop()
    {
        _stopping?.Cancel();
        _stopping?.Dispose();
        _stopping = null;
        _stopsAt = null;
    }

    private async Task StopLaterAsync(RunningGameBoard run, CancellationToken cancellationToken)
    {
        try
        {
            await Task.Delay(StopsAfter, realTime, cancellationToken);
        }
        catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
        {
            return;
        }
        lock (_lock)
        {
            if (_running != run || cancellationToken.IsCancellationRequested)
                return;
            _running = null;
            CancelStop();
        }
        await StopAsync(run);
    }

    private async Task StopAsync(RunningGameBoard run)
    {
        await run.StopAsync(CancellationToken.None);
        run.Dispose();
        logger.LogInformation("Stopped the demo board, with nobody watching");
    }

    public async ValueTask DisposeAsync()
    {
        RunningGameBoard? running;
        lock (_lock)
        {
            (running, _running) = (_running, null);
            CancelStop();
        }
        if (running is not null)
            await StopAsync(running);
    }
}
