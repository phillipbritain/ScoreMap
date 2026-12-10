using ScoreMap.Server.GameFeed;
using ScoreMap.Server.Games;

namespace ScoreMap.Server.Scenarios;

/// <summary>
/// The fake game feed provider (ADR-0009): stands in for ESPN's and answers from the running
/// scenario, so everything after the feed is the real code. The scenario starts when the provider
/// is made, and its timeline (if any) plays from then on the clock it is given, the scenario clock.
/// With play, the games play out from then, seeded by the scenario's name. Every game gets the game
/// panel's extra detail made up for it (see <see cref="ScenarioDetails"/>).
/// </summary>
public sealed class ScenarioGameFeedProvider : IGameFeedProvider
{
    private readonly Lock _lock = new();
    private readonly Scenario _scenario;
    private readonly TimeProvider _clock;
    private readonly DateTimeOffset _startedAt;
    private readonly ScenarioPlay? _play;
    private readonly ScenarioDetails _details;

    public ScenarioGameFeedProvider(Scenario scenario, TimeProvider clock, IReadOnlyList<League> leagues)
    {
        _scenario = scenario with { FootballLeagues = leagues.Where(league => league.Sport == Sport.Football).ToDictionary(league => league.Key) };
        _clock = clock;
        _startedAt = clock.GetUtcNow();
        if (scenario.Play is not null)
            _play = new ScenarioPlay(scenario, _startedAt, new Random(Scenario.StableSeed(scenario.Name)));
        _details = new ScenarioDetails(leagues);
    }

    public Task<IReadOnlyList<ProviderGame>> FetchScoreboardAsync(string leagueKey, CancellationToken cancellationToken)
    {
        lock (_lock)
        {
            var now = _clock.GetUtcNow();
            var all = _play is not null ? _play.GamesAt(now) : _scenario.GamesAt(_startedAt, now);
            var games = _details.Fill(leagueKey, all.Where(game => game.LeagueKey == leagueKey).ToList());
            return Task.FromResult(games);
        }
    }

    /// <summary>
    /// The league's Final games since the scenario started that started from <paramref name="from"/> up to
    /// <paramref name="to"/>, on the scenario clock: its Past events. It has none from before it started.
    /// </summary>
    public Task<IReadOnlyList<ProviderGame>> FetchFinalGamesAsync(
        string leagueKey, DateTimeOffset from, DateTimeOffset to, CancellationToken cancellationToken)
    {
        lock (_lock)
        {
            var now = _clock.GetUtcNow();
            var finals = _play is not null
                ? _play.FinalGamesAt(now)
                : _scenario.GamesAt(_startedAt, now).Where(game => game.Status == ProviderStatus.Final).ToList();
            var games = _details.Fill(leagueKey, finals
                .Where(game => game.LeagueKey == leagueKey && game.StartTime >= from && game.StartTime < to).ToList());
            return Task.FromResult(games);
        }
    }

    public Task<ProviderGame?> FindEventAsync(string leagueKey, string id, string? parentId, CancellationToken cancellationToken)
    {
        lock (_lock)
        {
            var now = _clock.GetUtcNow();
            var games = _play is not null ? _play.FinalGamesAt(now).Concat(_play.GamesAt(now)) : _scenario.GamesAt(_startedAt, now);
            var found = games.LastOrDefault(game => game.Id == id && game.LeagueKey == leagueKey && game.ParentEventId == parentId);
            return Task.FromResult(found is null ? null : _details.Fill(leagueKey, [found]).Single());
        }
    }

    /// <summary>
    /// A game's made-up details (see <see cref="ScenarioEventDetails"/>): one the scenario has now, or one of
    /// its Past events that has since dropped out; none for any other.
    /// </summary>
    public Task<GameDetails?> FetchGameDetailsAsync(League league, string id, CancellationToken cancellationToken)
    {
        lock (_lock)
        {
            var now = _clock.GetUtcNow();
            var all = _play is not null ? _play.FinalGamesAt(now).Concat(_play.GamesAt(now)) : _scenario.GamesAt(_startedAt, now);
            var game = all.LastOrDefault(game => game.Id == id && game.LeagueKey == league.Key);
            return Task.FromResult<GameDetails?>(game is null ? GameDetails.Empty : ScenarioEventDetails.For(league, game));
        }
    }

    /// <summary>About one game in five, picked by its id, so a game stays a top event for as long as it runs.</summary>
    public Task<IReadOnlySet<string>> FetchTopEventsAsync(CancellationToken cancellationToken)
    {
        var now = _clock.GetUtcNow();
        var all = _play is not null ? _play.GamesAt(now) : _scenario.GamesAt(_startedAt, now);
        IReadOnlySet<string> top = all.Select(game => game.Id).Where(IsTopEvent).ToHashSet();
        return Task.FromResult(top);
    }

    private static bool IsTopEvent(string gameId) => (uint)Scenario.StableSeed(gameId) % 5 == 0;
}
