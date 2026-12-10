using ScoreMap.Server.GameFeed;
using ScoreMap.Server.Games;
using ScoreMap.Server.Scenarios;
using ScoreMap.Server.Sports.Shared;
using static ScoreMap.Server.Sports.Shared.ScenarioFabrication;

namespace ScoreMap.Server.Sports;

internal sealed class FootballScenario(League league) : SportScenario(league)
{
    internal override SportPlay CreatePlay() => new CountdownPlay(League, new(3.5, [(7, 0.7), (3, 0.3)], 47, 3));

    protected override string NoteText(Random random) => Pick(random, "Rivalry Week", "Homecoming", "Wild Card Playoffs", "International Series");
    protected override int PlayedGames(Random random) => random.Next(2, 13);

    internal override (ProviderScoringPlay? LastScore, IReadOnlyList<ProviderKeyEvent> KeyEvents) Events(
        ProviderGame game, ScenarioSeen? seen, int minute) => (FootballScoring.For(League, game).LastOrDefault()?.Play, []);

    /// <summary>The ends of the 1st and 3rd quarters: play carries on with the same team; halftime starts over with a kickoff.</summary>
    internal override bool KeepsPossessionThroughBreak(ProviderGame game) => game.Period is 1 or 3;

    internal override ProviderSituation? Situation(ProviderGame game) => FootballReplay.At(League, game).Situation;

    /* ───────── Event details ───────── */

    protected override string[] Networks => ["ESPN", "ABC", "FOX", "CBS", "NBC", "ESPN2", "NFL Network", "Prime Video", "Netflix", "YouTube"];
    protected override string[] Moments => ["breaks free for a big gain", "makes a diving catch", "strips the ball loose"];
    internal override bool HasLineScore => true;
    internal override bool HasGamePageTabs => true;
    internal override IReadOnlyList<GameDetailTab> Tabs(ProviderGame game, bool upcoming) => game.Contest is ProviderSides
        ? (upcoming
            ? [GameDetailTab.Gamecast, GameDetailTab.Watch]
            : [GameDetailTab.Gamecast, GameDetailTab.BoxScore, GameDetailTab.Drives, GameDetailTab.TeamStats, GameDetailTab.Watch])
        : base.Tabs(game, upcoming);

    /// <summary>The replay's scores (see <see cref="FootballScoring"/>), each with the running score after it.</summary>
    internal override List<ScoredPlay> ScoringPlays(ProviderGame game, int periods)
    {
        var home = 0;
        var away = 0;
        return FootballScoring.For(League, game).Select(score =>
        {
            if (score.Home)
                home += score.Points;
            else
                away += score.Points;
            var elapsed = 1 - score.SecondsLeft / (60.0 * (League.PeriodClockMinutes ?? 15));
            return new ScoredPlay(score.Period, elapsed, FootballScoring.Clock(score.SecondsLeft), ProviderPeriodPhase.Playing,
                score.Home, score.Team, score.Text, score.Points, home, away);
        }).ToList();
    }

    internal override List<GameDrive> Drives(ProviderGame game, int? tourFootballPlays) =>
        FootballReplay.At(League, game, tourFootballPlays).Drives;

    internal override BoxScoreSection[] BoxScore =>
    [
        new("Passing", ["QB"], new("C/ATT", 18, 42, BoxScoreShape.Made), new("YDS", 120, 380), new("AVG", 5, 9, BoxScoreShape.Rate), new("TD", 0, 4), new("INT", 0, 2)),
        new("Rushing", ["RB", "RB", "QB"], new("CAR", 3, 22), new("YDS", 5, 130), new("AVG", 2, 7, BoxScoreShape.Rate), new("TD", 0, 2), new("LONG", 4, 45)),
        new("Receiving", ["WR", "WR", "TE", "RB"], new("REC", 1, 9), new("YDS", 8, 140), new("AVG", 6, 18, BoxScoreShape.Rate), new("TD", 0, 2), new("LONG", 8, 55)),
    ];

    internal override LeaderCategory[] LeaderCategories =>
    [
        new("Passing Yards", "Passing", "YDS", "C/ATT", "TD", "INT"),
        new("Rushing Yards", "Rushing", "YDS", "CAR", "TD"),
        new("Receiving Yards", "Receiving", "YDS", "REC", "TD"),
    ];

    internal override TeamStat[] TeamStats =>
    [
        new("1st Downs", 12, 26), new("Passing 1st downs", 6, 14, Indent: true), new("Rushing 1st downs", 3, 10, Indent: true),
        new("3rd down efficiency", 9, 15, TeamStatShape.Made), new("Total Yards", 220, 480), new("Passing", 150, 330),
        new("Comp/Att", 18, 40, TeamStatShape.Made, Indent: true), new("Rushing", 60, 180), new("Rushing Attempts", 18, 35, Indent: true),
        new("Turnovers", 0, 3), new("Possession", 0, 0, TeamStatShape.Time),
    ];
}
