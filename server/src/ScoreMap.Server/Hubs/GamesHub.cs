using Microsoft.AspNetCore.SignalR;
using ScoreMap.Server.Live;

namespace ScoreMap.Server.Hubs;

/// <summary>
/// The SignalR hub browsers connect to. Sends a snapshot of current games on connect
/// (including every automatic reconnect), through the running board's join operation.
/// Change events are pushed to it by the <see cref="RunningGameBoard"/>. Run locally on a scenario with a slow
/// start, it holds back the snapshot that long first, so the loading screen can be watched (ADR-0009).
/// A browser that connects with <see cref="DemoQuery"/> in the hub's address watches the demo board
/// instead of the real game board (ADR-0019).
/// </summary>
public sealed class GamesHub(GameBoards boards, TimeProvider realTime) : Hub
{
    public const string Path = "/hubs/games";

    /// <summary>The query parameter (any value) a demo's browser adds to <see cref="Path"/>.</summary>
    public const string DemoQuery = "demo";

    // Marks a demo's connection, for when it leaves.
    private const string WatchesDemo = "watches-demo";

    /// <summary>The group of browsers watching the real game board (or, locally, the pill's scenario).</summary>
    public const string RealGamesGroup = "real-games";

    /// <summary>Client method that receives the full list of current games.</summary>
    public const string SnapshotMessage = "Snapshot";

    /// <summary>Client method that receives one change event (a <see cref="Games.GameChange"/>).</summary>
    public const string ChangeMessage = "GameChanged";

    /// <summary>
    /// Client method that receives the scenario listing (a <see cref="Scenarios.ScenarioEndpoints.ScenarioListing"/>)
    /// after a switch or a change of speed, so every browser's scenario pill, media keys and clock follow
    /// (ADR-0009). Sent only when ScoreMap runs locally.
    /// </summary>
    public const string ScenarioChangedMessage = "ScenarioChanged";

    /// <summary>
    /// Client method that receives the game board's clock (a <see cref="Live.BoardClock"/>): after the
    /// snapshot on joining, and after a switch or a change of speed.
    /// </summary>
    public const string BoardClockMessage = "BoardClock";

    public override async Task OnConnectedAsync()
    {
        var demo = Context.GetHttpContext()?.Request.Query.ContainsKey(DemoQuery) == true;
        if (demo)
            Context.Items[WatchesDemo] = true;
        var (target, slowStart) = boards.JoinHub(Context.ConnectionId, demo);
        try
        {
            await ConnectAsync(target, slowStart);
        }
        catch
        {
            // SignalR doesn't call OnDisconnectedAsync when this throws.
            if (demo)
                boards.LeaveHub(Context.ConnectionId, demo: true);
            throw;
        }
        await base.OnConnectedAsync();
    }

    private async Task ConnectAsync(RunningGameBoard target, TimeSpan slowStart)
    {
        try
        {
            if (slowStart > TimeSpan.Zero)
                await Task.Delay(slowStart, realTime, Context.ConnectionAborted);
            await target.JoinAsync(Context.ConnectionId, Context.ConnectionAborted);
        }
        catch (OperationCanceledException) when (Context.ConnectionAborted.IsCancellationRequested)
        {
            // The browser left (closed or reloaded the page) before its snapshot was ready or sent. Nothing
            // went wrong, so return quietly rather than let SignalR log it as an error.
            return;
        }
    }

    public override Task OnDisconnectedAsync(Exception? exception)
    {
        boards.LeaveHub(Context.ConnectionId, Context.Items.ContainsKey(WatchesDemo));
        return base.OnDisconnectedAsync(exception);
    }
}
