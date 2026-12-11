using ScoreMap.Server.GameFeed;
using ScoreMap.Server.Games;
using ScoreMap.Server.Scenarios;

namespace ScoreMap.Server.Sports.Shared;

/// <summary>
/// One league's fabricated details and retained observations, private to a scenario provider: each event's
/// networks, and a two-sided event's records, note, last score, key events and Situation.
/// </summary>
internal sealed class SportScenarioDetails(SportScenario sport)
{
    private readonly Dictionary<string, ScenarioSeen> _seen = new();

    internal IReadOnlyList<ProviderGame> Fill(IReadOnlyList<ProviderGame> games)
    {
        var ids = games.Select(game => game.Id).ToHashSet();
        foreach (var id in _seen.Keys.Where(id => !ids.Contains(id)).ToList())
            _seen.Remove(id);
        return games.Select(FillOne).ToList();
    }

    /// <summary>Enriches a single event without pruning other events retained in this league's session.</summary>
    internal ProviderGame FillOne(ProviderGame game) => FillGame(game) with { Tv = sport.Tv(game) };

    private ProviderGame FillGame(ProviderGame game)
    {
        // A race has none of a two-sided event's detail; ESPN gives it none either.
        if (game.Contest is not ProviderSides)
            return game;
        game = sport.WithWrittenScore(game);
        var sides = game.Sides();
        var started = sides.Home.Score is not null || sides.Away.Score is not null;
        game = game with
        {
            Contest = new ProviderSides(sport.WithRecord(sides.Home), sport.WithRecord(sides.Away)),
            Note = sport.Note(game),
        };
        if (started && game.Status == ProviderStatus.InProgress && game.Phase is not ProviderPeriodPhase.Break
            && sport.Possession(game) is { } possession)
            game = game with { Situation = (game.Situation ?? new ProviderSituation(null)) with { Possession = possession } };
        if (!started || !sport.HasPlayDetails)
            return game;

        var seen = _seen.GetValueOrDefault(game.Id);
        // A Final event has no clock, so has played its whole game.
        var minute = sport.Minute(game);
        var (lastScore, keyEvents) = sport.Events(game, seen, minute);
        // The situation can follow from the score just made, as football's extra point does.
        game = game with { LastScore = lastScore };
        var situation = game.Status != ProviderStatus.InProgress ? null
            : game.Phase is not ProviderPeriodPhase.Break ? sport.Situation(game)
            // A break the ball carries over: where play stopped, down, distance and side in possession alike.
            : sport.KeepsPossessionThroughBreak(game) ? sport.Situation(game)
            : null;
        _seen[game.Id] = new ScenarioSeen(sides.Home.Score, sides.Away.Score, lastScore, keyEvents, Math.Max(minute, seen?.Minute ?? 0));

        return game with
        {
            LastScore = lastScore,
            KeyEvents = keyEvents,
            Situation = situation,
        };
    }
}

internal sealed record ScenarioSeen(int? Home, int? Away, ProviderScoringPlay? LastScore,
    IReadOnlyList<ProviderKeyEvent> KeyEvents, int Minute);
