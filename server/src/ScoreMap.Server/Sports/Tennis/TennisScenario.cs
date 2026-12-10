using ScoreMap.Server.GameFeed;
using ScoreMap.Server.Games;
using ScoreMap.Server.Scenarios;
using ScoreMap.Server.Sports.Shared;
using static ScoreMap.Server.Sports.Shared.ScenarioFabrication;

namespace ScoreMap.Server.Sports;

/// <summary>
/// Tennis in a scenario looks as it does live: play moves a match on set by set itself
/// (<see cref="TennisMatchPlay"/>), so its progress line and scoreline come from its sets; a player has
/// no record, a match no last score (nobody's play scores a game or set), and its note
/// is a round of the draw in tennis's shorthand.
/// </summary>
internal sealed class TennisScenario(League league) : SportScenario(league)
{
    internal override SidesPlay CreatePlay() => new TennisMatchPlay(League);

    /// <summary>Explicit sets are the score; shorthand alone stays as written outside play.</summary>
    internal static ProviderGame Written(ProviderGame game)
    {
        if (game.Sets.Count == 0)
            return game.EarlyEnding is null ? game : game with { Period = game.Period ?? 1 };
        var sides = game.Sides();
        return game with
        {
            Contest = new ProviderSides(
                sides.Home with { Score = game.Sets.Count(set => set.HomeWon == true) },
                sides.Away with { Score = game.Sets.Count(set => set.HomeWon == false) }),
            Period = game.Sets.Count,
            DisplayClock = null,
        };
    }

    internal override ProviderGame WithWrittenScore(ProviderGame game) => game.Contest is ProviderSides ? Written(game) : game;

    internal override ProviderTeam WithRecord(ProviderTeam team) => team;
    protected override string NoteText(Random random) => Pick(random, "R1", "R2", "R3", "R16", "QF", "SF", "Final");
    internal override bool HasPlayDetails => false;

    /// <summary>The server, who changes every game: the match's first server is picked by its id.</summary>
    internal override string? Possession(ProviderGame game)
    {
        var sides = game.Sides();
        var gamesPlayed = game.Sets.Sum(set => set.Home + set.Away);
        var homeServedFirst = Seeded(game.Id, "serve").Next(2) == 0;
        return gamesPlayed % 2 == 0 == homeServedFirst ? sides.Home.Abbreviation : sides.Away.Abbreviation;
    }

    /* ───────── Event details ───────── */

    protected override string[] Networks => ["Tennis Channel", "ESPN", "ESPN2", "ESPN+"];
    protected override string[] Moments => ["fires a winner down the line", "saves a break point", "hits a stunning lob"];

    internal override IReadOnlyList<GameDetailTab> Tabs(ProviderGame game, bool upcoming) =>
        game.Contest is ProviderSides && SportRules.For(Sport.Tennis).Scoreline(game) is not null
            ? [GameDetailTab.Score, GameDetailTab.Stats, GameDetailTab.Watch]
            : [GameDetailTab.Stats, GameDetailTab.Watch];

    /// <summary>None: its sets are its score (see <see cref="Written"/>).</summary>
    internal override List<ScoredPlay> ScoringPlays(ProviderGame game, int periods) => [];

    /// <summary>A side is its player.</summary>
    internal override string HighlightPlayer(ProviderTeam team) => team.FullName;

    internal override List<string> BoxScorePlayers(ProviderTeam team, int count) => [team.FullName];

    internal override BoxScoreSection[] BoxScore =>
    [
        new("Serve", BoxScoreSection.NoPositions(1), new("ACES", 0, 14), new("DF", 0, 6), new("1ST%", 55, 75, BoxScoreShape.Percent), new("BP WON", 0, 5)),
    ];
}
