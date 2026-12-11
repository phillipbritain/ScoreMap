using ScoreMap.Server.GameFeed;
using ScoreMap.Server.Games;
using ScoreMap.Server.Scenarios;
using ScoreMap.Server.Sports.Shared;
using static ScoreMap.Server.Sports.Shared.ScenarioFabrication;

namespace ScoreMap.Server.Sports;

internal sealed class BaseballScenario(League league) : SportScenario(league)
{
    internal override SportPlay CreatePlay() => new BaseballPlay(League, new(3, [(1, 0.65), (2, 0.25), (3, 0.08), (4, 0.02)], 11, 1));

    protected override int UsualScore => 1;
    protected override string NoteText(Random random) => Pick(random, $"Division Series - Game {random.Next(1, 6)}", "Doubleheader - Game 2", "Inclement Weather - Makeup date");
    protected override int PlayedGames(Random random) => random.Next(20, 150);

    protected override string ScoreText(int runs, Random random) => runs switch
    {
        1 when random.Next(3) == 0 => $"{Player(random)} homered to {Pick(random, "left", "center", "right")} ({random.Next(340, 460)} feet).",
        1 => $"{Player(random)} {Pick(random, "singled", "doubled", "hit a sacrifice fly")} to {Pick(random, "left", "center", "right")}, {Player(random)} scored.",
        4 => $"{Player(random)} hit a grand slam to {Pick(random, "left", "center", "right")} ({random.Next(360, 460)} feet).",
        _ => $"{Player(random)} {Pick(random, "doubled", "tripled", "homered")} to {Pick(random, "left", "center", "right")}, {runs} runs scored.",
    };
    protected override ProviderPeriodPhase ScorePhase(ProviderGame game) => game.Phase;
    protected override string? ScoreClock(ProviderGame game) => null;

    /// <summary>The at-bat under way; none between innings ("Mid 7th", "End 7th"), when nobody's at bat.</summary>
    internal override ProviderSituation? Situation(ProviderGame game)
    {
        if (game.Phase is ProviderPeriodPhase.InningMiddle or ProviderPeriodPhase.InningEnd)
            return null;
        var random = SituationRandom(game);
        var (batting, fielding) = (game.Contest, game.Phase) switch
        {
            (ProviderSides sides, ProviderPeriodPhase.InningBottom) => (sides.Home, sides.Away),
            (ProviderSides sides, _) => (sides.Away, sides.Home),
            _ => ((ProviderTeam?)null, (ProviderTeam?)null),
        };
        var inning = game.Period ?? 1;
        return new ProviderSituation(
            Pick(random, $"{Player(random)} struck out swinging.", $"{Player(random)} grounded out to second.", $"{Player(random)} flied out to center.", $"{Player(random)} walked."),
            Balls: random.Next(4), Strikes: random.Next(3), Outs: random.Next(3),
            OnFirst: random.NextDouble() < 0.35, OnSecond: random.NextDouble() < 0.25, OnThird: random.NextDouble() < 0.15,
            Batter: AtBat(batting, "Hitting", random, inning), Pitcher: AtBat(fielding, "Pitching", random, inning));
    }

    /// <summary>
    /// The batter and pitcher, from the sides' box scores (<see cref="SportScenario.Players"/>), so the
    /// Box Score tab has their lines: a hitter from the order, and the starter through the 6th, a reliever after;
    /// a batter with a made-up season's home runs and runs batted in.
    /// </summary>
    private SituationPlayer? AtBat(ProviderTeam? team, string section, Random random, int inning)
    {
        if (team is null)
            return null;
        var players = Players(team, section);
        if (players.Count == 0)
            return null;
        var (name, position) = section == "Pitching"
            ? players[inning <= 6 ? 0 : 1 + random.Next(players.Count - 1)]
            : players[random.Next(players.Count)];
        var player = new SituationPlayer(name, team.Abbreviation, position, null, null) { ShortName = name };
        if (section == "Pitching")
            return player;
        // The season's home runs and runs batted in, the same in each of the player's games; the box score has their average.
        var season = Seeded(League.Key, $"{team.FullName} {name} season");
        var homeRuns = season.Next(0, 36);
        return player with { Season = new SeasonBatting(null, $"{homeRuns}", $"{homeRuns * 2 + season.Next(5, 40)}") };
    }

    /* ───────── Event details ───────── */

    internal override List<GameAtBatLine> AtBat(ProviderGame game, IReadOnlyList<GameStatTeam> stats)
    {
        if (game.Status != ProviderStatus.InProgress || game.Contest is not ProviderSides sides || game.Situation is not { } s)
            return [];
        var possession = game.Phase switch
        {
            ProviderPeriodPhase.InningTop => sides.Away.Abbreviation,
            ProviderPeriodPhase.InningBottom => sides.Home.Abbreviation,
            _ => s.Possession,
        };
        return GameAtBat.From(s.Batter, s.Pitcher, possession, sides.Home.Abbreviation, sides.Away.Abbreviation, stats);
    }

    protected override string[] Networks => ["FOX", "FS1", "TBS", "ESPN", "MLB Network", "Apple TV", "NBC", "Netflix"];
    protected override string[] Moments => ["crushes a home run", "makes a diving stop", "strikes out the side"];
    protected override int NextScore(Random random) => OneOf(random, 1, 1, 1, 1, 2, 2, 3, 4);
    protected override bool HomeScoresLast => true;

    /// <summary>In the top of an inning, the home side hasn't batted in it yet.</summary>
    internal override bool HomeYetToBat(ProviderGame game) => game.Status != ProviderStatus.Final
        && game.Phase is ProviderPeriodPhase.InningTop or ProviderPeriodPhase.InningMiddle;

    protected override (string? Clock, ProviderPeriodPhase Phase) ScoringClock(int period, double elapsed, bool home, Random random) =>
        (null, home ? ProviderPeriodPhase.InningBottom : ProviderPeriodPhase.InningTop);

    internal override BoxScoreSection[] BoxScore =>
    [
        new("Hitting", ["CF", "SS", "1B", "DH", "3B", "RF", "LF", "C", "2B"], new("AB", 3, 5), new("R", 0, 2), new("H", 0, 2.9), new("RBI", 0, 3),
            new("HR", 0, 1.2), new("BB", 0, 2), new("K", 0, 3), new("AVG", 0.18, 0.33, BoxScoreShape.Fraction)),
        new("Pitching", ["SP", "RP", "RP"], new("IP", 1, 7, BoxScoreShape.Innings), new("H", 0, 8), new("R", 0, 5), new("ER", 0, 5), new("BB", 0, 4), new("K", 0, 10),
            new("PC-ST", 15, 105, BoxScoreShape.Thrown), new("ERA", 1.8, 5.5, BoxScoreShape.EarnedRunAverage)),
    ];

    /// <summary>
    /// The half-innings played: who's batting and who's pitching, its runs as hits that drive them in and
    /// three outs (fewer in the half under way), each with the score after it.
    /// </summary>
    internal override List<GamePlayGroup> PlayGroups(ProviderGame game, ProviderSides sides, int periods, List<ScoredPlay> scored)
    {
        var live = game.Status != ProviderStatus.Final;
        var groups = new List<GamePlayGroup>();
        var (homeScore, awayScore) = (0, 0);
        var batterUp = new Dictionary<bool, int> { [true] = 0, [false] = 0 };
        for (var inning = 1; inning <= periods; inning++)
        {
            foreach (var home in new[] { false, true })
            {
                var underWay = live && inning == periods;
                if (home && underWay && game.Phase is ProviderPeriodPhase.InningTop or ProviderPeriodPhase.InningMiddle)
                    continue;
                var current = underWay && (home ? game.Phase == ProviderPeriodPhase.InningBottom : game.Phase == ProviderPeriodPhase.InningTop);
                var (batting, fielding) = home ? (sides.Home, sides.Away) : (sides.Away, sides.Home);
                var lineup = Roster(League, batting.FullName, 12).Take(9).ToList();
                var pitcher = Roster(League, fielding.FullName, 12)[inning <= 6 ? 9 : 10];
                var random = Seeded(game.Id, $"half {inning} {home}");
                string Batter() => lineup[batterUp[home]++ % lineup.Count];
                var events = new List<(double Order, Func<GamePeriodPlay> Play)>();
                var (homeBefore, awayBefore) = (homeScore, awayScore);
                var runs = scored.Where(play => play.Period == inning && play.Home == home).ToList();
                // Its runs in the order they scored, wherever among its outs they come.
                var places = runs.Select(_ => random.NextDouble()).Order().ToList();
                foreach (var (run, at) in runs.Zip(places))
                {
                    var driven = home ? run.HomeScore - homeScore : run.AwayScore - awayScore;
                    var hit = driven >= 4 ? "homered to left" : Pick(random, "singled to center", "doubled to left", "singled to right");
                    var (h, a) = (run.HomeScore, run.AwayScore);
                    events.Add((at, () => new GamePeriodPlay(null, $"{Batter()} {hit}, {Runs(driven)} scored.", batting.Abbreviation, a, h, true)));
                    (homeScore, awayScore) = (run.HomeScore, run.AwayScore);
                }
                var outs = current ? game.Situation?.Outs ?? random.Next(3) : 3;
                for (var i = 0; i < outs; i++)
                {
                    var (h, a) = (homeScore, awayScore);
                    var text = Pick(random, "struck out swinging.", "grounded out to second.", "flied out to center.", "lined out to short.", "struck out looking.");
                    events.Add((i == outs - 1 && !current ? 2 : random.NextDouble(), () => new GamePeriodPlay(null, $"{Batter()} {text}", batting.Abbreviation, a, h, false)));
                }
                if (random.Next(3) == 0 || (current && events.Count == 0))
                {
                    var (h, a) = (homeScore, awayScore);
                    events.Add((random.NextDouble(), () => new GamePeriodPlay(null, $"{Batter()} {Pick(random, "walked.", "singled to left.")}", batting.Abbreviation, a, h, false)));
                }
                var plays = events.OrderBy(each => each.Order).Select(each => each.Play()).ToList();
                // Each play has the score after it: a run's, which holds for the plays after it.
                var (homeNow, awayNow) = (homeBefore, awayBefore);
                plays = plays.Select(play =>
                {
                    if (play.Scoring)
                        (homeNow, awayNow) = (play.HomeScore ?? homeNow, play.AwayScore ?? awayNow);
                    return play with { HomeScore = homeNow, AwayScore = awayNow };
                }).ToList();
                if (plays.Count > 0)
                    groups.Add(new GamePlayGroup($"{(home ? "Bottom" : "Top")} {ClockFormat.Ordinal(inning)}", batting.Abbreviation,
                        $"{pitcher} pitching for {fielding.Abbreviation}", plays));
            }
        }
        return groups;
    }

    private static string Runs(int runs) => runs <= 1 ? "a run" : $"{runs} runs";
}
