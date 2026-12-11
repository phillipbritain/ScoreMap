using Microsoft.AspNetCore.SignalR;
using Microsoft.Extensions.Options;
using ScoreMap.Server.GameFeed;
using ScoreMap.Server.Games;
using ScoreMap.Server.Hubs;
using ScoreMap.Server.Live;
using ScenarioListing = ScoreMap.Server.Scenarios.ScenarioEndpoints.ScenarioListing;

namespace ScoreMap.Server.Scenarios;

/// <summary>
/// The game feed provider when ScoreMap runs locally (ADR-0009): answers from the running scenario,
/// or from real games, and can be switched between them while the server runs. One source at a time
/// serves every browser. Picking a scenario starts it afresh, with the scenario clock set to its start
/// (noon Eastern on 4 August 2026) and running at the speed it had; the speed can be changed while a
/// scenario runs. The <see cref="RunningGameBoard"/> owns source and speed changes, with source reads
/// serialized so none reads the old scenario on the new clock.
/// </summary>
public sealed class ScenarioSwitcher : IGameFeedProvider
{
    /// <summary>The name that stands for real games, in the "Scenario" setting and in a switch.</summary>
    public const string RealGames = "real";

    /// <summary>The key the real games' provider (ESPN's) is registered under, behind the switcher.</summary>
    public const string RealGamesKey = "real-games";

    /// <summary>The most often a scenario is fetched, however fast its clock runs.</summary>
    public static readonly TimeSpan FastestPolling = TimeSpan.FromMilliseconds(250);

    private readonly IGameFeedProvider _realGames;
    private readonly PollingOptions _realPolling;
    private readonly ScenarioLibrary _library;
    private readonly TimeProvider _realTime;
    private readonly ScenarioClock _clock;
    private volatile Source _running;
    private readonly Lock _sourceGate = new();

    private sealed record Source(string Name, IGameFeedProvider Feed, bool CanControlPlay, TimeSpan SlowStart = default);

    public ScenarioSwitcher(
        [FromKeyedServices(RealGamesKey)] IGameFeedProvider realGames,
        IOptions<PollingOptions> realPolling,
        ScenarioLibrary library,
        TimeProvider realTime,
        string startWith,
        Speed speed)
    {
        _realGames = realGames;
        _realPolling = realPolling.Value;
        _library = library;
        _realTime = realTime;
        _clock = new ScenarioClock(realTime, speed);
        BoardClock = new BoardTime(this);
        // At the speed the clock was just made with.
        _running = Start(startWith, ReadScenario(startWith), speed: null);
    }

    /// <summary>The running scenario's name, or <see cref="RealGames"/>.</summary>
    public string Running => _running.Name;

    /// <summary>How often the poller should fetch for the running source: see <see cref="ScenarioPolling"/>.</summary>
    public PollingOptions Polling => IsRealGames(_running.Name) ? _realPolling : ScenarioPolling(_clock.Speed);

    /// <summary>
    /// How often a poller should fetch a scenario running at <paramref name="speed"/>: every league every
    /// second of real time divided by the speed, so scripted changes show up straight away and don't
    /// arrive bunched together at high speeds, but no more often than <see cref="FastestPolling"/>.
    /// Paused, it fetches as at Normal.
    /// </summary>
    public static PollingOptions ScenarioPolling(Speed speed)
    {
        var interval = TimeSpan.FromSeconds(1) / Math.Max(speed.Times, Speed.Normal.Times);
        if (interval < FastestPolling)
            interval = FastestPolling;
        return new PollingOptions { LiveInterval = interval, QuietInterval = interval };
    }

    /// <summary>
    /// Whether the speed can be changed: while a scenario whose games change over time (with play or a
    /// timeline) runs, not while one whose games stand still does, nor while real games, which play in
    /// real time, do.
    /// </summary>
    public bool CanControlPlay => _running.CanControlPlay;

    /// <summary>
    /// How long, in real time, each browser that connects waits for its first games: the running
    /// scenario's slow start, or none.
    /// </summary>
    public TimeSpan SlowStart => _running.SlowStart;

    /// <summary>How fast the scenario clock runs, kept wherever play can't be controlled.</summary>
    public Speed Speed => _clock.Speed;

    /// <summary>The time games are on now: the scenario clock while a scenario runs, else the real time.</summary>
    public ClockAnchor Clock
    {
        get
        {
            if (!IsRealGames(_running.Name))
                return _clock.Anchor;
            return ClockAnchor.RealTime(_realTime);
        }
    }

    /// <summary>The game board's clock: <see cref="Clock"/>'s reading.</summary>
    public TimeProvider BoardClock { get; }

    /// <summary>The board clock sent to browsers: the scenario clock at its speed, or real time on real events.</summary>
    public BoardClock CurrentBoardClock()
    {
        var anchor = Clock;
        return new(anchor.At, anchor.Reads, RunningRealGames ? 1 : Speed.Times);
    }

    /// <summary>Current scenario controls snapshot for browsers.</summary>
    internal ScenarioListing Listing() => new(
        Running, Scenarios, Speed.Name, Speed.All, CanControlPlay, Clock, StartsSlowly: SlowStart > TimeSpan.Zero);

    /// <summary>A coherent listing of the scenario controls, serialized with changes on <paramref name="board"/>.</summary>
    public Task<ScenarioListing> ScenarioListingAsync(RunningGameBoard board, CancellationToken cancellationToken) =>
        board.ReadUnderGateAsync(Listing, cancellationToken);

    /// <summary>Starts <paramref name="name"/> afresh on <paramref name="board"/>, retiring old work and broadcasting under its gate.</summary>
    public Task<ScenarioListing> StartAfreshAsync(
        RunningGameBoard board, string name, Speed? speed, CancellationToken cancellationToken)
    {
        // Reading/validating a scenario file must not delay delivery or retire a working source on failure.
        var scenario = ReadScenario(name);
        return board.ReconfigureAsync(
            () => (SwitchTo(name, scenario, speed), Listing()),
            (viewers, listing, ct) => viewers.SendAsync(GamesHub.ScenarioChangedMessage, listing, ct),
            cancellationToken);
    }

    /// <summary>Continues at <paramref name="speed"/> on <paramref name="board"/>, retiring old-clock work and broadcasting under its gate.</summary>
    public Task<ScenarioListing> ChangeSpeedAsync(
        RunningGameBoard board, Speed speed, CancellationToken cancellationToken) =>
        board.ReconfigureAsync(
            () => (ChangeSpeed(speed), Listing()),
            (viewers, listing, ct) => viewers.SendAsync(GamesHub.ScenarioChangedMessage, listing, ct),
            cancellationToken);

    /// <summary>The names of the scenario files, in order.</summary>
    public IReadOnlyList<string> Scenarios => _library.Names;

    /// <summary>
    /// Whether <paramref name="name"/> is something to switch to: a scenario file, or <see cref="RealGames"/>.
    /// </summary>
    public bool Has(string name) => IsRealGames(name) || Scenarios.Contains(name);

    /// <summary>Reads and validates a scenario before the running board takes its gate.</summary>
    internal Scenario? ReadScenario(string name) => IsRealGames(name) ? null : _library.Read(name);

    /// <summary>
    /// Switches to the scenario <paramref name="name"/>, started afresh, at <paramref name="speed"/> if
    /// given (else at the speed it had), or to real games, and returns the <see cref="Polling"/> for it.
    /// Started Paused, its games stand still as they start. The scenario is already read and validated.
    /// </summary>
    internal PollingOptions SwitchTo(string name, Scenario? scenario, Speed? speed)
    {
        lock (_sourceGate)
        {
            _running = Start(name, scenario, speed);
            return Polling;
        }
    }

    /// <summary>
    /// Runs the scenario clock at <paramref name="speed"/> from its reading now, so the running scenario
    /// carries on from where it is, and returns the <see cref="Polling"/> for that speed. Throws an
    /// <see cref="InvalidOperationException"/> where play can't be controlled (<see cref="CanControlPlay"/>).
    /// </summary>
    internal PollingOptions ChangeSpeed(Speed speed)
    {
        lock (_sourceGate)
        {
            if (IsRealGames(_running.Name))
                throw new InvalidOperationException("Real games play in real time, so their speed can't be changed");
            if (!_running.CanControlPlay)
                throw new InvalidOperationException(
                    $"The games in scenario \"{_running.Name}\" stand still, with no play or timeline, so its speed can't be changed");
            _clock.ChangeSpeed(speed);
            return Polling;
        }
    }

    /// <summary>Whether real games are running rather than a scenario.</summary>
    public bool RunningRealGames => IsRealGames(_running.Name);

    public Task<IReadOnlyList<ProviderGame>> FetchScoreboardAsync(string leagueKey, CancellationToken cancellationToken)
    {
        lock (_sourceGate)
        {
            cancellationToken.ThrowIfCancellationRequested();
            return _running.Feed.FetchScoreboardAsync(leagueKey, cancellationToken);
        }
    }

    public Task<IReadOnlyList<ProviderGame>> FetchFinalGamesAsync(
        string leagueKey, DateTimeOffset from, DateTimeOffset to, CancellationToken cancellationToken)
    {
        lock (_sourceGate)
        {
            cancellationToken.ThrowIfCancellationRequested();
            return _running.Feed.FetchFinalGamesAsync(leagueKey, from, to, cancellationToken);
        }
    }

    public Task<ProviderGame?> FindEventAsync(string leagueKey, string id, string? parentId, CancellationToken cancellationToken)
    {
        lock (_sourceGate)
        {
            cancellationToken.ThrowIfCancellationRequested();
            return _running.Feed.FindEventAsync(leagueKey, id, parentId, cancellationToken);
        }
    }

    public Task<GameDetails?> FetchGameDetailsAsync(League league, string id, CancellationToken cancellationToken)
    {
        lock (_sourceGate)
            return _running.Feed.FetchGameDetailsAsync(league, id, cancellationToken);
    }

    public Task<IReadOnlySet<string>> FetchTopEventsAsync(CancellationToken cancellationToken)
    {
        lock (_sourceGate)
        {
            cancellationToken.ThrowIfCancellationRequested();
            return _running.Feed.FetchTopEventsAsync(cancellationToken);
        }
    }

    private Source Start(string name, Scenario? scenario, Speed? speed)
    {
        if (IsRealGames(name))
        {
            if (speed is not null)
                _clock.Restart(speed);
            return new Source(RealGames, _realGames, CanControlPlay: false);
        }
        ArgumentNullException.ThrowIfNull(scenario);
        _clock.Restart(speed);
        return new Source(name, _library.Start(scenario, _clock), CanControlPlay: scenario.ChangesOverTime, scenario.SlowStart);
    }

    private static bool IsRealGames(string name) => name.Equals(RealGames, StringComparison.OrdinalIgnoreCase);

    /// <summary>A clock reading the switcher's <see cref="Clock"/>; timers and timestamps stay on the real clock.</summary>
    private sealed class BoardTime(ScenarioSwitcher switcher) : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => switcher.Clock.Reads;
    }
}
