using ScoreMap.Server.GameFeed;
using ScoreMap.Server.Games;
using ScoreMap.Server.Scenarios;
using ScoreMap.Server.Sports.Shared;
using static ScoreMap.Server.Sports.Shared.ScenarioFabrication;

namespace ScoreMap.Server.Sports;

internal sealed class RugbyScenario(League league) : SportScenario(league)
{
    private static readonly (int Points, double Chance)[] Scores = [(7, 0.4), (5, 0.2), (3, 0.4)];
    internal override SportPlay CreatePlay() => new MinutePlay(League, new(5.5, Scores, 60, null));

    protected override string NoteText(Random random) => Pick(random, "Round 3", "Triple Crown decider", "Grand Slam decider");
    internal override ProviderTeam WithRecord(ProviderTeam team) => team;

    internal override int Minute(ProviderGame game) => MinuteEvents.At(game, League);

    internal override (ProviderScoringPlay? LastScore, IReadOnlyList<ProviderKeyEvent> KeyEvents) Events(ProviderGame game, ScenarioSeen? seen, int minute)
    {
        var events = seen?.KeyEvents.ToList() ?? [];
        var sides = game.Sides();
        void ScoresFor(ProviderTeam team, int had, int has)
        {
            var random = Seeded(game.Id, $"{team.Abbreviation} {had}-{has}");
            for (var left = has - had; left > 0;)
            {
                var points = RugbyScore(left, random);
                if (points < 2)
                    break;
                var at = seen is null ? random.Next(1, Math.Max(2, minute)) : minute;
                KeyEventKind[] kinds = points switch
                {
                    7 => [KeyEventKind.Try, KeyEventKind.Conversion],
                    5 => [KeyEventKind.Try],
                    3 => [random.NextDouble() < 0.1 ? KeyEventKind.DropGoal : KeyEventKind.PenaltyGoal],
                    _ => [KeyEventKind.Conversion],
                };
                var kicker = Player(random);
                events.AddRange(kinds.Select(kind =>
                    new ProviderKeyEvent(kind, team.Abbreviation, kind == KeyEventKind.Try ? Player(random) : kicker, $"{at}'")));
                left -= points;
            }
        }
        ScoresFor(sides.Home, seen?.Home ?? 0, sides.Home.Score ?? 0);
        ScoresFor(sides.Away, seen?.Away ?? 0, sides.Away.Score ?? 0);
        MinuteEvents.Cards(events, game, seen?.Minute ?? 0, minute, chance: 0.02, redChance: 0.002);
        return MinuteEvents.InOrder(events, kind => kind switch
        {
            KeyEventKind.Try => "Try",
            KeyEventKind.Conversion => "Conversion",
            KeyEventKind.DropGoal => "Drop goal",
            _ => "Penalty goal",
        });
    }

    private static int RugbyScore(int left, Random random)
    {
        static bool AddsUp(int points) => points is 0 or 3 or >= 5;
        var fits = Scores.Where(score => AddsUp(left - score.Points)).ToArray();
        if (fits.Length == 0)
            return Math.Min(left, 2);
        var roll = random.NextDouble() * fits.Sum(score => score.Chance);
        foreach (var (points, chance) in fits)
        {
            if (roll < chance)
                return points;
            roll -= chance;
        }
        return fits[^1].Points;
    }

    /* ───────── Event details ───────── */

    private const int Half = 40;

    protected override string[] Networks => ["Peacock", "CNBC", "ESPN+"];
    protected override string[] Moments => ["powers over for a try", "makes a try-saving tackle", "breaks the line"];
    internal override bool HasGamePageTabs => true;
    internal override IReadOnlyList<GameDetailTab> Tabs(ProviderGame game, bool upcoming) => game.Contest is ProviderSides
        ? (upcoming
            ? [GameDetailTab.Summary, GameDetailTab.Lineups, GameDetailTab.Table, GameDetailTab.Watch]
            : [GameDetailTab.Summary, GameDetailTab.MatchStats, GameDetailTab.PlayerStats, GameDetailTab.Lineups, GameDetailTab.Table, GameDetailTab.Watch])
        : base.Tabs(game, upcoming);
    protected override int NextScore(Random random) => OneOf(random, 7, 7, 5, 3, 3);
    internal override double? ElapsedNow(ProviderGame game) => ElapsedInHalf(game, Half);

    protected override (string? Clock, ProviderPeriodPhase Phase) ScoringClock(int period, double elapsed, bool home, Random random) =>
        MinuteClock(Half, period, elapsed);

    protected override (string Text, GameScorer? Scorer) ScoringPlay(ProviderTeam team, int points, Random random) => (points switch
    {
        7 => $"{Player(random)} Try, {Player(random)} Conversion",
        5 => $"{Player(random)} Try",
        _ => $"{Player(random)} Penalty Goal",
    }, null);

    /// <summary>Rugby's positions by shirt number, 1 to 23: the forwards, the backs, then the replacements.</summary>
    private static readonly string[] Positions =
        ["P", "H", "P", "L", "L", "F", "F", "N8", "SH", "FH", "W", "C", "C", "W", "FB", "R", "R", "R", "R", "R", "R", "R", "R"];

    // Its Player Stats, the same players as its lineups.
    internal override BoxScoreSection[] BoxScore =>
    [
        new("Player Stats", Positions, new("PTS", 0, 8), new("T", 0, 1.4), new("TA", 0, 1.3), new("CG", 0, 1.2), new("PG", 0, 1.2),
            new("R", 0, 14), new("MR", 0, 90), new("CB", 0, 3), new("DB", 0, 5), new("TC", 0, 15), new("YC", 0, 1.1), new("RC", 0, 1.02)),
    ];

    internal override TeamStat[] TeamStats =>
    [
        new("Possession", 38, 62, TeamStatShape.Share, Group: "General"), new("Territory", 35, 65, TeamStatShape.Share, Group: "General"),
        new("Tackles", 80, 180, Group: "Defence"), new("Missed Tackles", 5, 25, Group: "Defence"),
        new("Clean Breaks", 2, 12, Group: "Attack"), new("Metres Made", 250, 650, Group: "Attack"),
        new("Turnovers Conceded", 6, 18, Group: "Discipline"), new("Penalties Conceded", 6, 14, Group: "Discipline"),
    ];

    internal override List<GameLineup> Lineups(ProviderSides sides) => [Lineup(sides.Away), Lineup(sides.Home)];

    /// <summary>A side's matchday squad, 1 to 23, as its Player Stats lists them.</summary>
    private GameLineup Lineup(ProviderTeam team) =>
        new(team.Abbreviation, Roster(League, team.FullName, Positions.Length).Select((name, index) =>
            new GameLineupPlayer(Text(index + 1), name, Positions[index], index < 15)).ToList());

    private static readonly string[] SixNations = ["England", "France", "Ireland", "Italy", "Scotland", "Wales"];

    /// <summary>
    /// The table: the Six Nations' six when it's theirs, else the two sides, each with a made-up record
    /// whose points add up (4 a win, 2 a draw, and bonus points).
    /// </summary>
    internal override List<GameStandings> Standings(ProviderGame game, ProviderSides sides)
    {
        var teams = new[] { sides.Home.FullName, sides.Away.FullName }.All(SixNations.Contains) ? SixNations : [sides.Away.FullName, sides.Home.FullName];
        var played = 1 + Seeded(League.Key, "table round").Next(5);
        var rows = teams.Select(team =>
        {
            var random = Seeded(League.Key, $"{team} table");
            var won = random.Next(played + 1);
            var drawn = random.Next(played - won + 1) / 2;
            var lost = played - won - drawn;
            var bonus = random.Next(played + 1);
            var points = 4 * won + 2 * drawn + bonus;
            var difference = random.Next(-60, 61);
            return (Team: team, Points: points, Values: new List<string>
                { Text(played), Text(won), Text(drawn), Text(lost), difference > 0 ? $"+{difference}" : Text(difference), Text(bonus), Text(points) });
        }).OrderByDescending(row => row.Points).ToList();
        return [new GameStandings(League.Name, ["GP", "W", "D", "L", "PD", "BP", "P"], rows.Select(row => new GameStandingsRow(row.Team, row.Values)).ToList())];
    }
}
