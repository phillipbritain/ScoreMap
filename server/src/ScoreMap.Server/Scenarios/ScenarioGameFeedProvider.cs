using ScoreMap.Server.GameFeed;
using ScoreMap.Server.Games;
using ScoreMap.Server.Sports;
using ScoreMap.Server.Sports.Shared;

namespace ScoreMap.Server.Scenarios;

/// <summary>
/// The fake game feed provider (ADR-0009): stands in for ESPN's and answers from the running
/// scenario, so everything after the feed is the real code. The scenario starts when the provider
/// is made, and its timeline (if any) plays from then on the clock it is given, the scenario clock.
/// With play, the games play out from then, seeded by the scenario's name. Every event gets its
/// made-up links and panel detail enriched consistently behind the <see cref="IGameFeedProvider"/> seam.
/// </summary>
public sealed class ScenarioGameFeedProvider : IGameFeedProvider
{
    private readonly Lock _lock = new();
    private readonly Scenario _scenario;
    private readonly TimeProvider _clock;
    private readonly DateTimeOffset _startedAt;
    private readonly ScenarioPlay? _play;
    private readonly Dictionary<string, SportScenarioDetails> _details;

    public ScenarioGameFeedProvider(Scenario scenario, TimeProvider clock, IReadOnlyList<League> leagues)
    {
        var sports = leagues.ToDictionary(league => league.Key, ScenarioSports.For);
        _scenario = scenario with { Sports = sports };
        _clock = clock;
        _startedAt = clock.GetUtcNow();
        if (scenario.Play is not null)
            _play = new ScenarioPlay(scenario, _startedAt, new Random(Scenario.StableSeed(scenario.Name)));
        _details = sports.ToDictionary(entry => entry.Key, entry => entry.Value.CreateDetails());
    }

    public Task<IReadOnlyList<ProviderGame>> FetchScoreboardAsync(string leagueKey, CancellationToken cancellationToken)
    {
        lock (_lock)
        {
            var games = Snapshot(includeDroppedFinals: false)
                .Where(game => game.LeagueKey == leagueKey).ToList();
            return Task.FromResult(EnrichBoard(leagueKey, games));
        }
    }

    /// <summary>
    /// The league's Final events since the scenario started that started from <paramref name="from"/> up to
    /// <paramref name="to"/>, on the scenario clock: its Past events. It has none from before it started.
    /// </summary>
    public Task<IReadOnlyList<ProviderGame>> FetchFinalGamesAsync(
        string leagueKey, DateTimeOffset from, DateTimeOffset to, CancellationToken cancellationToken)
    {
        lock (_lock)
        {
            var finals = FinalsSnapshot()
                .Where(game => game.LeagueKey == leagueKey && game.StartTime >= from && game.StartTime < to).ToList();
            return Task.FromResult(EnrichEach(leagueKey, finals));
        }
    }

    public Task<ProviderGame?> FindEventAsync(string leagueKey, string id, string? parentId, CancellationToken cancellationToken)
    {
        lock (_lock)
        {
            var found = Snapshot(includeDroppedFinals: true)
                .LastOrDefault(game => game.Id == id && game.LeagueKey == leagueKey && game.ParentEventId == parentId);
            return Task.FromResult(found is null ? null : EnrichOne(leagueKey, found));
        }
    }

    /// <summary>
    /// An event's made-up details (see <see cref="ScenarioEventDetails"/>): one the scenario has now, or one of
    /// its Past events that has since dropped out; none for any other.
    /// </summary>
    public Task<GameDetails?> FetchGameDetailsAsync(League league, string id, CancellationToken cancellationToken)
    {
        lock (_lock)
        {
            var game = Snapshot(includeDroppedFinals: true)
                .LastOrDefault(item => item.Id == id && item.LeagueKey == league.Key);
            return Task.FromResult<GameDetails?>(game is null
                ? GameDetails.Empty
                : ScenarioEventDetails.For(league, EnrichOne(league.Key, game)));
        }
    }

    /// <summary>About one event in five, picked by its id, so an event stays a top event for as long as it runs.</summary>
    public Task<IReadOnlySet<string>> FetchTopEventsAsync(CancellationToken cancellationToken)
    {
        lock (_lock)
        {
            IReadOnlySet<string> top = Snapshot(includeDroppedFinals: false)
                .Select(game => game.Id).Where(IsTopEvent).ToHashSet();
            return Task.FromResult(top);
        }
    }

    private IEnumerable<ProviderGame> Snapshot(bool includeDroppedFinals)
    {
        var now = _clock.GetUtcNow();
        if (_play is null)
            return _scenario.GamesAt(_startedAt, now);
        return includeDroppedFinals ? _play.FinalGamesAt(now).Concat(_play.GamesAt(now)) : _play.GamesAt(now);
    }

    private IEnumerable<ProviderGame> FinalsSnapshot()
    {
        var now = _clock.GetUtcNow();
        return _play is not null
            ? _play.FinalGamesAt(now)
            : _scenario.GamesAt(_startedAt, now).Where(game => game.Status == ProviderStatus.Final);
    }

    private IReadOnlyList<ProviderGame> EnrichBoard(string leagueKey, IReadOnlyList<ProviderGame> games)
    {
        var filled = _details.TryGetValue(leagueKey, out var details) ? details.Fill(games) : games;
        return filled.Select(WithLink).ToList();
    }

    private IReadOnlyList<ProviderGame> EnrichEach(string leagueKey, IReadOnlyList<ProviderGame> games) =>
        games.Select(game => EnrichOne(leagueKey, game)).ToList();

    private ProviderGame EnrichOne(string leagueKey, ProviderGame game)
    {
        var filled = _details.TryGetValue(leagueKey, out var details) ? details.FillOne(game) : game;
        return WithLink(filled);
    }

    private static ProviderGame WithLink(ProviderGame game) =>
        game.EspnUrl is not null ? game : game with { EspnUrl = ScenarioLinks.For(game.Id).EspnUrl };

    private static bool IsTopEvent(string gameId) => (uint)Scenario.StableSeed(gameId) % 5 == 0;
}
