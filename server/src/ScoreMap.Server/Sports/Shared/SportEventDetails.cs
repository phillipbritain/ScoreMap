using System.Globalization;
using ScoreMap.Server.GameFeed;
using ScoreMap.Server.Games;
using ScoreMap.Server.Scenarios;
using ScoreMap.Server.Sports.Shared;
using static ScoreMap.Server.Sports.Shared.ScenarioFabrication;

namespace ScoreMap.Server.Sports;

/// <summary>
/// A score in a made-up game's event details: its period, clock and phase, the side (home or not, and its
/// abbreviation), what happened, its points, and both sides' scores after it.
/// </summary>
internal sealed record ScoredPlay(int Period, double Elapsed, string? Clock, ProviderPeriodPhase Phase, bool Home, string Team,
    string Text, int Points, int HomeScore, int AwayScore, GameScorer? Scorer = null);

/// <summary>
/// The sport's parts of a made-up game's event details (see <see cref="ScenarioEventDetails"/>, which puts
/// them together): its networks and highlights, box score, scores, and the tabs of ESPN's game page it has.
/// A sport without a part has the default, most often none.
/// </summary>
internal abstract partial class SportScenario
{
    /// <summary>The game with the score its sport reads from it; tennis's is its sets.</summary>
    internal virtual ProviderGame WithWrittenScore(ProviderGame game) => game;

    /* ───────── Watch ───────── */

    /// <summary>The TV networks a game of this sport may be on, from which each game's are picked.</summary>
    protected abstract string[] Networks { get; }

    /// <summary>A made-up game's TV networks, one or two, as its event panel lists them.</summary>
    internal List<string> Broadcasts(ProviderGame game)
    {
        var random = Seeded(game.Id, "broadcasts");
        return Networks.OrderBy(_ => random.Next()).Take(1 + random.Next(2)).ToList();
    }

    /// <summary>A made-up game's TV networks for its list card: those its event panel lists, joined ("ESPN, ABC").</summary>
    internal string Tv(ProviderGame game) => string.Join(", ", Broadcasts(game));

    /// <summary>Three highlights a player of this sport has, picked by index so two players' differ.</summary>
    protected abstract string[] Moments { get; }

    internal string Moment(int which) => Moments[which];

    /// <summary>The player a side's highlights are of: its first on the roster, or a tennis side's own player.</summary>
    internal virtual string HighlightPlayer(ProviderTeam team) => Roster(League, team.FullName, 1)[0];

    /* ───────── How far through ───────── */

    /// <summary>How far through a game not yet over is, from its period; a race's laps say nothing without its length.</summary>
    internal virtual double PeriodProgress(ProviderGame game) => game.Period is { } period
        ? Math.Clamp((period - 0.5) / Math.Max(1, League.Regulation), 0.1, 1)
        : 0.5;

    /// <summary>How far through the current period play is, from its clock; null when it can't tell.</summary>
    internal virtual double? ElapsedNow(ProviderGame game)
    {
        var clock = game.DisplayClock;
        if (string.IsNullOrEmpty(clock))
            return null;
        if (League.PeriodClockMinutes is not { } minutes)
            return null;
        var parts = clock.Split(':');
        if (parts.Length != 2 || !int.TryParse(parts[0], out var left) || !double.TryParse(parts[1], CultureInfo.InvariantCulture, out var seconds))
            return null;
        return Math.Clamp(1 - (left * 60 + seconds) / (minutes * 60.0), 0, 1);
    }

    /// <summary>How far through its half a game on a minute clock ("67'") is, a half <paramref name="half"/> minutes long.</summary>
    protected static double? ElapsedInHalf(ProviderGame game, int half)
    {
        var clock = game.DisplayClock;
        if (string.IsNullOrEmpty(clock))
            return null;
        return int.TryParse(clock.Split('\'', '+')[0], out var minute)
            ? Math.Clamp((minute - half * ((game.Period ?? 1) - 1)) / (double)half, 0, 1)
            : null;
    }

    /* ───────── Line score and scoring plays ───────── */

    /// <summary>Whether the sport's Gamecast has the score by period.</summary>
    internal virtual bool HasLineScore => false;

    /// <summary>Whether the home side hasn't batted yet in the period under way (baseball's top of an inning).</summary>
    internal virtual bool HomeYetToBat(ProviderGame game) => false;

    /// <summary>Whether its running score after each scoring play says something; not where the sides bat in turn.</summary>
    internal virtual bool HasRunningScore => true;

    /// <summary>The game's scores so far, in the order they came, made up to reach each side's score.</summary>
    internal virtual List<ScoredPlay> ScoringPlays(ProviderGame game, int periods)
    {
        var sides = game.Sides();
        var plays = new List<(int Period, double Elapsed, bool Home, int Points, string Text, string? Clock, ProviderPeriodPhase Phase, GameScorer? Scorer)>();
        foreach (var (team, home) in new[] { (sides.Home, true), (sides.Away, false) })
        {
            var remaining = team.Score ?? 0;
            var sizes = Seeded(game.Id, $"{team.Abbreviation} scoring");
            for (var i = 0; remaining > 0 && i < MostScoringPlays; i++)
            {
                var points = Math.Min(remaining, NextScore(sizes));
                remaining -= points;
                var random = Seeded(game.Id, $"{team.Abbreviation} score {i}");
                var period = ScoringPeriod(game, team, home, periods, random);
                var elapsed = random.NextDouble();
                if (period == periods && game.Status != ProviderStatus.Final && ElapsedNow(game) is { } now)
                    elapsed *= now;
                var (text, scorer) = ScoringPlay(team, points, random);
                var (clock, phase) = ScoringClock(period, elapsed, home, random);
                plays.Add((period, elapsed, home, points, text, clock, phase, scorer));
            }
        }

        var (homeRunning, awayRunning) = (0, 0);
        var scored = new List<ScoredPlay>();
        foreach (var play in plays.OrderBy(play => play.Period).ThenBy(play => HomeScoresLast && play.Home).ThenBy(play => play.Elapsed))
        {
            if (play.Home)
                homeRunning += play.Points;
            else
                awayRunning += play.Points;
            var team = play.Home ? sides.Home.Abbreviation : sides.Away.Abbreviation;
            scored.Add(new ScoredPlay(play.Period, play.Elapsed, play.Clock, play.Phase, play.Home, team, play.Text, play.Points, homeRunning, awayRunning,
                play.Scorer));
        }
        return scored;
    }

    /// <summary>
    /// The points of a side's next score in its made-up history, so the history is varied (see
    /// <see cref="UsualScore"/> for the one the scoreboard takes the last score to be).
    /// </summary>
    protected virtual int NextScore(Random random) => 1;

    /// <summary>The most scoring plays a side has.</summary>
    protected virtual int MostScoringPlays => 100;

    /// <summary>Which period a side's score came in, of those played.</summary>
    protected virtual int ScoringPeriod(ProviderGame game, ProviderTeam team, bool home, int periods, Random random)
    {
        // A home side's runs come in the bottom of an inning, which the current one may not have reached.
        var last = home && HomeYetToBat(game) ? Math.Max(1, periods - 1) : periods;
        return 1 + random.Next(last);
    }

    /// <summary>Whether, in a period, the home side's scores all come after the away side's: an inning's top before its bottom.</summary>
    protected virtual bool HomeScoresLast => false;

    /// <summary>
    /// What a scoring play of <paramref name="points"/> for <paramref name="team"/> says, and who scored where its
    /// sport says; its sport's last-score wording (<see cref="ScoreText"/>) where it has one.
    /// </summary>
    protected virtual (string Text, GameScorer? Scorer) ScoringPlay(ProviderTeam team, int points, Random random) =>
        (ScoreText(points, random) ?? $"{Player(random)} scores", null);

    /// <summary>A scoring play's clock and phase, <paramref name="elapsed"/> through its period: a countdown clock by default.</summary>
    protected virtual (string? Clock, ProviderPeriodPhase Phase) ScoringClock(int period, double elapsed, bool home, Random random)
    {
        var left = (int)Math.Round((1 - elapsed) * (League.PeriodClockMinutes ?? 15) * 60);
        return ($"{left / 60}:{left % 60:00}", ProviderPeriodPhase.Playing);
    }

    /// <summary>A minute clock's scoring play ("23'"), <paramref name="elapsed"/> through a half <paramref name="half"/> minutes long.</summary>
    protected static (string? Clock, ProviderPeriodPhase Phase) MinuteClock(int half, int period, double elapsed) =>
        ($"{half * (Math.Min(period, 2) - 1) + 1 + (int)(elapsed * (half - 1))}'", ProviderPeriodPhase.Playing);

    /* ───────── Box Score ───────── */

    /// <summary>The sport's box score tables, as ESPN has them (soccer's and rugby's are their Player Stats).</summary>
    internal virtual BoxScoreSection[] BoxScore => [];

    /// <summary>A side's players in its box score, <paramref name="count"/> of them, the same in each of its games.</summary>
    internal virtual List<string> BoxScorePlayers(ProviderTeam team, int count) => Roster(League, team.FullName, count);

    /// <summary>
    /// The players in one of a team's box score tables ("Hitting"), each with their position, as its box score
    /// lists them in every game: so a scenario's situation can name the batter and pitcher it shows.
    /// </summary>
    internal List<(string Name, string Position)> Players(ProviderTeam team, string section)
    {
        var sections = BoxScore;
        var roster = Roster(League, team.FullName, sections.Sum(s => s.Players));
        var skip = 0;
        foreach (var each in sections)
        {
            if (each.Name == section)
                return roster.Skip(skip).Take(each.Players).Zip(each.Positions).ToList();
            skip += each.Players;
        }
        return [];
    }

    /// <summary>A field's leaderboard: golf's rounds, or a race's laps, laps led and pit stops.</summary>
    internal GameStatSection FieldStats(ProviderGame game, ProviderField field) => Field.Stats(game, field);

    /// <summary>A fight card's bouts' stats so far.</summary>
    internal static List<GameStatSection> BoutStats(ProviderGame game, ProviderBouts card) => FightCardPlay.Instance.Stats(game, card);

    /* ───────── ESPN's game-page tabs ───────── */

    /// <summary>The tabs of the event panel's details for <paramref name="game"/>, in order.</summary>
    internal virtual IReadOnlyList<GameDetailTab> Tabs(ProviderGame game, bool upcoming) =>
        game.Contest is ProviderSides
            ? [GameDetailTab.Scoring, GameDetailTab.Stats, GameDetailTab.Watch]
            : [GameDetailTab.Stats, GameDetailTab.Watch];

    /// <summary>
    /// Whether a game of two sides has ESPN's game-page tabs (see <see cref="GameDetails"/>): the Matchup
    /// Predictor before it starts, then Game Leaders, Team Stats and the rest of what the sport has.
    /// </summary>
    internal virtual bool HasGamePageTabs => false;

    /// <summary>Gamecast's Game Leaders, each led by the player with the most of it in the box score.</summary>
    internal virtual LeaderCategory[] LeaderCategories => [];

    /// <summary>Each side's goalie on Gamecast, from its box score.</summary>
    internal virtual List<GameGoalie> Goalies(IReadOnlyList<GameStatTeam> stats, ProviderSides sides) => [];

    /// <summary>The Team Stats tab's stats.</summary>
    internal virtual TeamStat[] TeamStats => [];

    /// <summary>The Play-by-Play tab's groups of plays, built round the game's scores.</summary>
    internal virtual List<GamePlayGroup> PlayGroups(ProviderGame game, ProviderSides sides, int periods, List<ScoredPlay> scored) => [];

    /// <summary>Football's drives, up to the event clock or the welcome tour's play count.</summary>
    internal virtual List<GameDrive> Drives(ProviderGame game, int? tourFootballPlays) => [];

    /// <summary>The Commentary tab, built round the game's scores.</summary>
    internal virtual List<GameCommentary> Commentary(ProviderGame game, ProviderSides sides, List<ScoredPlay> scored) => [];

    /// <summary>Each side's lineup, away first; known before the start.</summary>
    internal virtual List<GameLineup> Lineups(ProviderSides sides) => [];

    /// <summary>The league's table; known before the start.</summary>
    internal virtual List<GameStandings> Standings(ProviderGame game, ProviderSides sides) => [];
}
