using ScoreMap.Server.GameFeed;
using ScoreMap.Server.Games;
using ScoreMap.Server.Sports;

namespace ScoreMap.Server.Scenarios;

/// <summary>
/// A named set of made-up games at real venues, shown in place of real games when ScoreMap runs
/// locally (ADR-0009). Read from a scenario file by <see cref="ScenarioReader"/>, checked against
/// the configured leagues. With a <see cref="Timeline"/>, its games change as the script says; with
/// <see cref="Play"/>, they play like real games, at random (see <see cref="ScenarioPlay"/>). With a
/// <see cref="SlowStart"/>, the server holds back each browser's first games that long, in real time,
/// so the loading screen can be watched (see <see cref="Hubs.GamesHub"/>).
/// </summary>
public sealed record Scenario(
    string Name, IReadOnlyList<ScenarioGame> Games, ScenarioTimeline? Timeline = null, PlaySettings? Play = null,
    TimeSpan SlowStart = default)
{
    internal IReadOnlyDictionary<string, League> FootballLeagues { get; init; } = new Dictionary<string, League>();

    /// <summary>Whether its games change over time, with play or a timeline, rather than standing still.</summary>
    public bool ChangesOverTime => Play is not null || Timeline is not null;

    /// <summary>
    /// The games as the feed reports them at <paramref name="now"/>, for a scenario that started at
    /// <paramref name="startedAt"/>. Each time the timeline ends the scenario starts again: its games
    /// come back as they were written, as fresh copies under new ids, so a Final game never goes
    /// back to Live (ADR-0009).
    /// </summary>
    public IReadOnlyList<ProviderGame> GamesAt(DateTimeOffset startedAt, DateTimeOffset now)
    {
        if (Timeline is null)
            return Games.Select(game => game.ToProviderGame(startedAt)).ToList();

        var loop = Math.Max(0, (now - startedAt).Ticks / Timeline.Length.Ticks);
        var loopStartedAt = startedAt + Timeline.Length * loop;
        var changes = Timeline.ChangesUntil(now - loopStartedAt).ToList();
        return Games.Select(initial =>
        {
            var game = initial;
            var id = CopyId(game.Id, loop);
            var snapshot = game.ToProviderGame(loopStartedAt) with { Id = id };
            var league = FootballLeagues.GetValueOrDefault(game.LeagueKey);
            foreach (var change in changes.Where(change => change.GameId == initial.Id))
            {
                game = change.ApplyTo(game);
                var next = game.ToProviderGame(loopStartedAt) with { Id = id };
                snapshot = league is null ? next : FootballScoring.Advanced(league, snapshot, next);
            }
            return snapshot;
        }).ToList();
    }

    /// <summary>
    /// The seed for a scenario's random choices (its fill, and its play), the same for a name on
    /// every run (unlike <see cref="string.GetHashCode()"/>), so a scenario plays the same way each start.
    /// </summary>
    internal static int StableSeed(string name)
    {
        // FNV-1a.
        var hash = 2166136261u;
        foreach (var c in name)
            hash = unchecked((hash ^ c) * 16777619u);
        return unchecked((int)hash);
    }

    /// <summary>The id of a game's copy in a loop: as written the first time round, then <c>&lt;id&gt;-loop2</c>, and so on.</summary>
    private static string CopyId(string id, long loop) => loop == 0 ? id : $"{id}-loop{loop + 1}";
}

/// <summary>
/// One made-up game in a scenario. <see cref="StartsIn"/> is its start relative to when the scenario
/// started (negative for a game already under way). <see cref="Situation"/> is where play stands, if
/// the scenario says (in baseball, the runners on base); it stays as written while the game plays.
/// Its <see cref="Contest"/> is two sides, or written out in full, a race's or golf tournament's field or a fight card's bouts; fill makes
/// games between two sides, while play also advances written fields and fight cards.
/// </summary>
public sealed record ScenarioGame(
    string Id,
    string LeagueKey,
    TimeSpan StartsIn,
    ProviderContest Contest,
    ProviderVenue Venue,
    ProviderStatus Status,
    string? Clock,
    int? Period,
    ProviderPeriodPhase Phase)
{
    public IReadOnlyList<ProviderSet> Sets { get; init; } = [];

    public ProviderEarlyEnding? EarlyEnding { get; init; }

    public ProviderSituation? Situation { get; init; }

    /// <summary>A race's or a fight card's name, as the feed gives it for one (see <see cref="ProviderGame.Note"/>); null for any other game.</summary>
    public string? Note { get; init; }

    /// <summary>The game's two sides, for a game the scenario knows is between two sides.</summary>
    public ProviderSides Sides => (ProviderSides)Contest;

    /// <summary>The game as the feed reports it, for a scenario that started at <paramref name="scenarioStart"/>.</summary>
    public ProviderGame ToProviderGame(DateTimeOffset scenarioStart) => new(
        Id: Id,
        LeagueKey: LeagueKey,
        StartTime: scenarioStart + StartsIn,
        Contest: Contest,
        Status: Status,
        DisplayClock: Clock,
        Period: Period,
        Venue: Venue,
        Phase: Phase)
    {
        Sets = Sets,
        EarlyEnding = EarlyEnding,
        Situation = Situation,
        Note = Note,
    };
}
