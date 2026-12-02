using Microsoft.Extensions.Time.Testing;
using ScoreMap.Server.GameFeed;
using ScoreMap.Server.Games;

namespace ScoreMap.Server.Tests.Support;

/// <summary>A game feed provider whose scoreboards the test sets directly, and which counts every fetch.</summary>
public sealed class FakeGameFeedProvider : IGameFeedProvider
{
    private readonly Dictionary<string, IReadOnlyList<ProviderGame>> _scoreboards = new();
    private readonly Dictionary<string, int> _fetches = new();
    private readonly Dictionary<string, CancellationToken> _fetchTokens = new();

    public CancellationToken FetchToken(string leagueKey)
    {
        lock (_scoreboards) return _fetchTokens[leagueKey];
    }
    private TaskCompletionSource _fetchChanged = NewSignal();
    private static TaskCompletionSource NewSignal() => new(TaskCreationOptions.RunContinuationsAsynchronously);
    private TaskCompletionSource? _topEventsGate;
    private bool _holdAll;
    private int _activeFetches;
    private int _maximumConcurrentFetches;
    public int ActiveFetches { get { lock (_scoreboards) return _activeFetches; } }
    public int MaximumConcurrentFetches { get { lock (_scoreboards) return _maximumConcurrentFetches; } }

    private async Task<T> ObserveFetchAsync<T>(Func<Task<T>> fetch)
    {
        lock (_scoreboards)
        {
            _activeFetches++;
            _maximumConcurrentFetches = Math.Max(_maximumConcurrentFetches, _activeFetches);
        }
        try { return await fetch(); }
        finally { lock (_scoreboards) _activeFetches--; }
    }

    private readonly HashSet<string> _ignoreCancellation = [];

    public void HoldAllScoreboards() { lock (_scoreboards) _holdAll = true; }
    public void HoldTopEvents() { lock (_scoreboards) _topEventsGate = NewSignal(); }
    public void ReleaseTopEvents() { lock (_scoreboards) _topEventsGate?.TrySetResult(); }
    /// <summary>Lets one fetch in progress under <see cref="HoldTopEvents"/> or <see cref="HoldAllScoreboards"/> finish.</summary>
    public void ReleaseOneHeldFetch()
    {
        lock (_scoreboards)
        {
            if (_topEventsFetches > 0 && _topEventsGate is { Task.IsCompleted: false } topEvents)
            {
                topEvents.TrySetResult();
                return;
            }
            var (leagueKey, gate) = _gates.First();
            _gates.Remove(leagueKey);
            gate.TrySetResult();
        }
    }
    public int TotalFetches { get { lock (_scoreboards) return _fetches.Values.Sum() + _topEventsFetches; } }
    public Task WaitForTotalFetchesAsync(int count) => WaitForAsync(() => TotalFetches >= count);

    private void Fetched()
    {
        var changed = _fetchChanged;
        _fetchChanged = NewSignal();
        changed.TrySetResult();
    }
    private readonly HashSet<string> _failing = [];
    private readonly HashSet<string> _timingOut = [];
    private readonly HashSet<string> _holding = [];
    private readonly Dictionary<string, (FakeTimeProvider Clock, TimeSpan Takes)> _slow = new();
    private readonly Dictionary<string, TaskCompletionSource> _gates = new();
    private readonly TaskCompletionSource _heldFetchCanceled = new(TaskCreationOptions.RunContinuationsAsynchronously);

    private IReadOnlySet<string> _topEvents = new HashSet<string>();
    private bool _topEventsFailing;
    private int _topEventsFetches;

    /// <summary>Sets the games, by id, the feed lists as its top events.</summary>
    public void SetTopEvents(params string[] gameIds)
    {
        lock (_scoreboards)
            _topEvents = gameIds.ToHashSet();
    }

    /// <summary>Makes every fetch of the top events throw, as if their source were down.</summary>
    public void FailTopEvents()
    {
        lock (_scoreboards)
            _topEventsFailing = true;
    }

    /// <summary>How many times the top events have been fetched.</summary>
    public int TopEventsFetches
    {
        get
        {
            lock (_scoreboards)
                return _topEventsFetches;
        }
    }

    public Task<IReadOnlySet<string>> FetchTopEventsAsync(CancellationToken cancellationToken) =>
        ObserveFetchAsync(() => FetchTopEvents(cancellationToken));

    private Task<IReadOnlySet<string>> FetchTopEvents(CancellationToken cancellationToken)
    {
        lock (_scoreboards)
        {
            _topEventsFetches++;
            Fetched();
            if (_topEventsGate is { } gate)
                return TopEventsOnceReleasedAsync(gate.Task, cancellationToken);
            return _topEventsFailing
                ? Task.FromException<IReadOnlySet<string>>(new HttpRequestException("top events are down"))
                : Task.FromResult(_topEvents);
        }
    }

    private async Task<IReadOnlySet<string>> TopEventsOnceReleasedAsync(Task release, CancellationToken cancellationToken)
    {
        await release.WaitAsync(cancellationToken);
        lock (_scoreboards) return _topEvents;
    }

    public void SetScoreboard(string leagueKey, params ProviderGame[] games)
    {
        lock (_scoreboards)
            _scoreboards[leagueKey] = games;
    }

    /// <summary>Makes every fetch of the league throw, as if the source were down.</summary>
    public void Fail(string leagueKey)
    {
        lock (_scoreboards)
            _failing.Add(leagueKey);
    }

    /// <summary>
    /// Makes every fetch of the league time out, failing the way HttpClient does when its
    /// timeout passes: a TaskCanceledException (an OperationCanceledException) around a TimeoutException.
    /// </summary>
    public void TimeOut(string leagueKey)
    {
        lock (_scoreboards)
            _timingOut.Add(leagueKey);
    }

    /// <summary>
    /// Makes fetches of the league hang until whoever asked cancels them, as a slow source would
    /// leave a snapshot waiting. See <see cref="HeldFetchCanceledAsync"/>.
    /// </summary>
    public void Hold(string leagueKey)
    {
        lock (_scoreboards)
            _holding.Add(leagueKey);
    }

    /// <summary>
    /// Makes every fetch of the league take <paramref name="takes"/> on <paramref name="clock"/>, as a
    /// slow source would (or as a test moving the clock while a fetch is under way does).
    /// </summary>
    public void TakeTime(string leagueKey, FakeTimeProvider clock, TimeSpan takes)
    {
        lock (_scoreboards)
            _slow[leagueKey] = (clock, takes);
    }

    /// <summary>
    /// Makes every fetch of the league answer only after <paramref name="takes"/> of real time, as a
    /// feed far away would: real, as some waits on the server are bounded in real time.
    /// </summary>
    public void AnswerAfter(string leagueKey, TimeSpan takes)
    {
        lock (_scoreboards)
            _answerAfter[leagueKey] = takes;
    }

    private readonly Dictionary<string, TimeSpan> _answerAfter = new();

    private async Task<IReadOnlyList<ProviderGame>> AnswerLaterAsync(string leagueKey, TimeSpan takes, CancellationToken cancellationToken)
    {
        await Task.Delay(takes, cancellationToken);
        lock (_scoreboards)
            return Scoreboard(leagueKey);
    }

    /// <summary>
    /// Makes fetches of the league wait until <see cref="Release"/> is called, then answer as usual: a
    /// fetch under way for as long as a test needs.
    /// </summary>
    public void HoldUntilReleased(string leagueKey, bool ignoreCancellation = false)
    {
        lock (_scoreboards)
        {
            _gates[leagueKey] = NewSignal();
            if (ignoreCancellation) _ignoreCancellation.Add(leagueKey);
        }
    }

    /// <summary>Lets fetches of the league waiting since <see cref="HoldUntilReleased"/> go on, and later ones through.</summary>
    public void Release(string leagueKey)
    {
        lock (_scoreboards)
        {
            if (_gates.Remove(leagueKey, out var gate))
                gate.TrySetResult();
        }
    }

    /// <summary>Waits (in real time, briefly) until a held fetch has been canceled.</summary>
    public Task HeldFetchCanceledAsync() => _heldFetchCanceled.Task.WaitAsync(TimeSpan.FromSeconds(10));

    /// <summary>How many times the league's scoreboard has been fetched.</summary>
    public int Fetches(string leagueKey)
    {
        lock (_scoreboards)
            return _fetches.GetValueOrDefault(leagueKey);
    }

    /// <summary>Waits (in real time, briefly) until the league has been fetched at least <paramref name="count"/> times.</summary>
    public Task WaitForFetchesAsync(string leagueKey, int count) => WaitForAsync(() => Fetches(leagueKey) >= count);

    private async Task WaitForAsync(Func<bool> reached)
    {
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(10));
        while (true)
        {
            Task changed;
            lock (_scoreboards)
            {
                if (reached()) return;
                changed = _fetchChanged.Task;
            }
            await changed.WaitAsync(timeout.Token);
        }
    }

    public Task<IReadOnlyList<ProviderGame>> FetchScoreboardAsync(string leagueKey, CancellationToken cancellationToken) =>
        ObserveFetchAsync(() => FetchScoreboard(leagueKey, cancellationToken));

    public async Task<ProviderGame?> FindEventAsync(string leagueKey, string id, string? parentId, CancellationToken cancellationToken) =>
        (await FetchScoreboardAsync(leagueKey, cancellationToken)).FirstOrDefault(game => game.Id == id && game.ParentEventId == parentId);

    private Task<IReadOnlyList<ProviderGame>> FetchScoreboard(string leagueKey, CancellationToken cancellationToken)
    {
        (FakeTimeProvider Clock, TimeSpan Takes) slow;
        lock (_scoreboards)
            _slow.TryGetValue(leagueKey, out slow);
        slow.Clock?.Advance(slow.Takes);
        lock (_scoreboards)
        {
            _fetchTokens[leagueKey] = cancellationToken;
            _fetches[leagueKey] = _fetches.GetValueOrDefault(leagueKey) + 1;
            Fetched();
            if (_holdAll && !_gates.ContainsKey(leagueKey))
                _gates[leagueKey] = NewSignal();
            if (_failing.Contains(leagueKey))
                return Task.FromException<IReadOnlyList<ProviderGame>>(new HttpRequestException("feed is down"));
            if (_holding.Contains(leagueKey))
                return HangUntilCanceledAsync(cancellationToken);
            if (_timingOut.Contains(leagueKey))
                return Task.FromException<IReadOnlyList<ProviderGame>>(new TaskCanceledException(
                    "The request was canceled due to the configured HttpClient.Timeout of 10 seconds elapsing.",
                    new TimeoutException("The operation was canceled.")));
            if (_answerAfter.TryGetValue(leagueKey, out var takes))
                return AnswerLaterAsync(leagueKey, takes, cancellationToken);
            if (_gates.TryGetValue(leagueKey, out var gate))
                return AnswerOnceReleasedAsync(leagueKey, gate.Task, _ignoreCancellation.Contains(leagueKey) ? CancellationToken.None : cancellationToken);
            return Task.FromResult(Scoreboard(leagueKey));
        }
    }

    private readonly Dictionary<string, GameDetails?> _details = new();

    /// <summary>What a game's details come back as; null as if the feed failed. Unset, they're empty.</summary>
    public void SetDetails(string id, GameDetails? details)
    {
        lock (_scoreboards)
            _details[id] = details;
    }

    public Task<GameDetails?> FetchGameDetailsAsync(League league, string id, CancellationToken cancellationToken)
    {
        lock (_scoreboards)
            return Task.FromResult(_details.TryGetValue(id, out var details) ? details : GameDetails.Empty);
    }

    private readonly List<(string LeagueKey, DateTimeOffset From, DateTimeOffset To)> _finalGamesAsked = [];

    /// <summary>Every span a league's Final games were asked for in, for Past events, in order.</summary>
    public IReadOnlyList<(string LeagueKey, DateTimeOffset From, DateTimeOffset To)> FinalGamesAsked
    {
        get { lock (_scoreboards) return _finalGamesAsked.ToList(); }
    }

    private readonly HashSet<string> _failingFinalGames = [];

    /// <summary>Makes asking for the league's Final games throw, while its scoreboard still answers.</summary>
    public void FailFinalGames(string leagueKey)
    {
        lock (_scoreboards)
            _failingFinalGames.Add(leagueKey);
    }

    /// <summary>
    /// The league's scoreboard games that are Final and started in the span, as the real feed answers for
    /// Past events; it fails, hangs or times out as the league's scoreboard is set to.
    /// </summary>
    public async Task<IReadOnlyList<ProviderGame>> FetchFinalGamesAsync(
        string leagueKey, DateTimeOffset from, DateTimeOffset to, CancellationToken cancellationToken)
    {
        lock (_scoreboards)
        {
            _finalGamesAsked.Add((leagueKey, from, to));
            if (_failingFinalGames.Contains(leagueKey))
                throw new HttpRequestException("feed is down");
        }
        var games = await FetchScoreboardAsync(leagueKey, cancellationToken);
        return games.Where(game => game.Status == ProviderStatus.Final && game.StartTime >= from && game.StartTime < to).ToList();
    }

    private async Task<IReadOnlyList<ProviderGame>> AnswerOnceReleasedAsync(string leagueKey, Task release, CancellationToken cancellationToken)
    {
        await release.WaitAsync(cancellationToken);
        lock (_scoreboards)
            return Scoreboard(leagueKey);
    }

    // Call holding the lock on _scoreboards.
    private IReadOnlyList<ProviderGame> Scoreboard(string leagueKey) =>
        _scoreboards.TryGetValue(leagueKey, out var games) ? games : [];

    private async Task<IReadOnlyList<ProviderGame>> HangUntilCanceledAsync(CancellationToken cancellationToken)
    {
        try
        {
            await Task.Delay(Timeout.Infinite, cancellationToken);
            return [];
        }
        finally
        {
            _heldFetchCanceled.TrySetResult();
        }
    }
}
