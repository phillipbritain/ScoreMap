using System.Globalization;
using ScoreMap.Server.GameFeed;
using ScoreMap.Server.Games;
using ScoreMap.Server.Sports;
using ScoreMap.Server.Sports.Shared;
using static ScoreMap.Server.Sports.Shared.ScenarioFabrication;

namespace ScoreMap.Server.Scenarios;

/// <summary>
/// The event details for a made-up game (a scenario's, a demo's or the welcome tour's), shaped as
/// ESPN's summary is mapped so the panel needs nothing of its own for them: something in each tab the
/// game's sport has, made up from the game itself. Each part is picked by the game's id, so a game gets
/// the same details every time it's asked about, and they grow as it goes on: a period's score once it
/// has begun, scoring plays as its scores rise, drives and players' stats in step with how far through
/// it is. Nothing need add up (a line score needn't sum to the score), but nothing is below zero, and
/// only football has drives. An event not yet started has only a preview video, its networks, each side's
/// chance of winning, and rugby's lineups and table. Videos
/// go to ESPN's home page, as a scenario game's ESPN link does (see <see cref="ScenarioLinks"/>), and play
/// a public sample stream in the in-app player, so it can be tried on a local run; demos and the welcome
/// tour leave that out (see <see cref="GameDetailsEndpoint"/>).
/// This puts the details together the same way for every sport; what's the sport's own (its networks, box
/// score, scores, play-by-play and the rest) comes from its <see cref="SportScenario"/>.
/// </summary>
public static class ScenarioEventDetails
{
    private const string VideoPage = "https://www.espn.com/";

    /// <summary>Mux's public HLS test stream (Big Buck Bunny), which any site may load.</summary>
    private static readonly VideoPlayback SampleVideo = new("hls", "https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8");

    public static GameDetails For(League league, ProviderGame game, int? tourFootballPlays = null)
    {
        var rules = SportRules.For(league.Sport);
        var sport = ScenarioSports.For(league);
        game = sport.WithWrittenScore(game);
        var broadcasts = sport.Broadcasts(game);
        var upcoming = game.Status == ProviderStatus.Scheduled;
        var tabs = game.Contest is ProviderSides
            ? rules.DetailTabs(upcoming, rules.Scoreline(game) is not null)
            : [GameDetailTab.Stats, GameDetailTab.Watch];
        var regulation = game.Contest is ProviderSides && rules.HasLineScore ? league.Regulation : (int?)null;
        if (!Started(game))
            return WithBeforeStartTabs(GameDetails.Empty with
            {
                Tabs = tabs,
                Regulation = regulation,
                Videos = Videos(league, sport, game, progress: 0),
                Broadcasts = broadcasts,
            }, rules, sport, game);

        var progress = Progress(sport, game);
        var videos = Videos(league, sport, game, progress);
        switch (game.Contest)
        {
            case ProviderSides sides:
                var periods = PlayedPeriods(league, game);
                var drives = sport.Drives(game, tourFootballPlays);
                var scored = sport.ScoringPlays(game, periods);
                var details = new GameDetails(
                    PeriodScores(league, rules, sport, game, periods, scored), sides.Home.Score?.ToString(CultureInfo.InvariantCulture),
                    sides.Away.Score?.ToString(CultureInfo.InvariantCulture), Scoring(league, rules, sport, scored),
                    drives,
                    [TeamStats(sport, game, sides.Home, progress), TeamStats(sport, game, sides.Away, progress)],
                    videos, broadcasts)
                {
                    Tabs = tabs,
                    Regulation = regulation,
                };
                return WithTabs(details, rules, sport, game, sides, progress, periods, scored);
            case ProviderField field:
                var leaders = sport.FieldStats(game, field);
                return GameDetails.Empty with
                {
                    Tabs = tabs,
                    Stats = leaders.Players.Count > 0 ? [new GameStatTeam(league.Name, [leaders])] : [],
                    Videos = videos,
                    Broadcasts = broadcasts,
                };
            case ProviderBouts card:
                var bouts = SportScenario.BoutStats(game, card);
                return GameDetails.Empty with
                {
                    Tabs = tabs,
                    Stats = bouts.Count > 0 ? [new GameStatTeam(league.Name, bouts)] : [],
                    Videos = videos,
                    Broadcasts = broadcasts,
                };
            default:
                return GameDetails.Empty with { Tabs = tabs, Videos = videos, Broadcasts = broadcasts };
        }
    }

    private static bool Started(ProviderGame game) =>
        game.Status is ProviderStatus.InProgress or ProviderStatus.Delayed or ProviderStatus.Final or ProviderStatus.Suspended
        && game.Contest switch
        {
            ProviderSides sides => sides.Home.Score is not null || sides.Away.Score is not null,
            ProviderBouts card => card.Bouts.Any(bout => bout.Status != ProviderStatus.Scheduled),
            _ => true,
        };

    /// <summary>How far through the game is, from a little above 0 to 1 once it's over.</summary>
    private static double Progress(SportScenario sport, ProviderGame game)
    {
        if (game.Status == ProviderStatus.Final)
            return 1;
        return game.Contest switch
        {
            ProviderBouts card => Math.Max(0.1, (double)card.Bouts.Count(bout => bout.Status != ProviderStatus.Scheduled) / card.Bouts.Count),
            _ => sport.PeriodProgress(game),
        };
    }

    private static int PlayedPeriods(League league, ProviderGame game) => game.Status == ProviderStatus.Final
        ? Math.Max(game.Period ?? league.Regulation, league.Regulation)
        : Math.Max(game.Period ?? 1, 1);

    /// <summary>
    /// The score by period, each side's points in it summed from its scores (see <see cref="SportScenario.ScoringPlays"/>),
    /// so it adds up to the game's score; none for a period not yet played, nor the home side's half of an
    /// inning it hasn't batted in yet.
    /// </summary>
    private static List<GamePeriodScore> PeriodScores(League league, SportRule rules, SportScenario sport, ProviderGame game, int periods, List<ScoredPlay> scored)
    {
        if (!rules.HasLineScore)
            return [];
        var homeYetToBat = sport.HomeYetToBat(game);
        string Points(int period, bool home) =>
            scored.Where(play => play.Period == period && play.Home == home).Sum(play => play.Points).ToString(CultureInfo.InvariantCulture);
        return Enumerable.Range(1, Math.Max(periods, league.Regulation)).Select(period => new GamePeriodScore(
            rules.PeriodLabel(league, period),
            period > periods || (period == periods && homeYetToBat) ? null : Points(period, home: true),
            period > periods ? null : Points(period, home: false))).ToList();
    }

    private static List<GameScoringPlay> Scoring(League league, SportRule rules, SportScenario sport, List<ScoredPlay> scored)
    {
        var running = sport.HasRunningScore;
        return scored.Select(play => new GameScoringPlay(play.Team, play.Text,
            rules.When(new ProviderScoringPlay(play.Team, play.Text, play.Period, play.Clock, play.Phase), league),
            running ? play.HomeScore : null, running ? play.AwayScore : null) { Scorer = play.Scorer }).ToList();
    }

    private static GameStatTeam TeamStats(SportScenario sport, ProviderGame game, ProviderTeam team, double progress)
    {
        var sections = sport.BoxScore;
        var roster = sport.BoxScorePlayers(team, sections.Sum(section => section.Players));
        var next = 0;
        return new GameStatTeam(team.Abbreviation, sections.Select(section =>
        {
            var players = roster.Skip(next).Take(section.Players).Select((name, index) => new GameStatPlayer(name,
                section.Columns.Select(column => column.Value(Seeded(game.Id, $"{team.Abbreviation} {section.Name} {name} {column.Label}"), progress))
                    .ToList()) { Position = section.Positions[index] }).ToList();
            next += section.Players;
            return new GameStatSection(section.Name, section.Columns.Select(column => column.Label).ToList(), players);
        }).ToList());
    }

    private static List<GameVideo> Videos(League league, SportScenario sport, ProviderGame game, double progress)
    {
        var random = Seeded(game.Id, "videos");
        var (who, star, rival) = game.Contest switch
        {
            ProviderSides sides => ($"{sides.Away.FullName} vs. {sides.Home.FullName}",
                sport.HighlightPlayer(sides.Home), sport.HighlightPlayer(sides.Away)),
            ProviderField { Entries.Count: > 1 } field => (game.Note ?? league.Name, field.Entries[0].Name, field.Entries[1].Name),
            ProviderBouts { Bouts.Count: > 0 } card => ($"{card.Bouts[0].First.Name} vs. {card.Bouts[0].Second.Name}",
                card.Bouts[0].First.Name, card.Bouts[0].Second.Name),
            _ => (game.Note ?? league.Name, null, null),
        };
        var moment = random.Next(3);
        List<string> titles = progress == 0 ? [$"Preview: {who}"] :
        [
            $"Highlights: {who}",
            .. star is null ? Array.Empty<string>() : [$"{star} {sport.Moment(moment)}"],
            .. rival is null ? Array.Empty<string>() : [$"{rival} {sport.Moment((moment + 1 + random.Next(2)) % 3)}"],
            $"Best plays: {who}",
            game.Status == ProviderStatus.Final ? $"Recap: {who}" : $"Inside the action: {who}",
        ];
        var count = progress == 0 ? 1 : Math.Min(titles.Count, 2 + (int)(progress * 3));
        return titles.Take(count).Select((title, index) =>
            new GameVideo(title, $"{VideoPage}#scenario-video-{index + 1}", random.Next(30, 241), Playback: SampleVideo)).ToList();
    }

    /* ───────── ESPN's game-page tabs ───────── */

    /// <summary>
    /// A game's parts for the event panel's tabs in a sport with ESPN's game-page tabs (see <see cref="GameDetails"/>),
    /// made up as the rest of its details are: picked by its id, growing as it goes on, from its own scores, key
    /// events and players' stats, so a leader is the player with the most in the box score and a play's running
    /// score ends at the game's.
    /// </summary>
    private static GameDetails WithTabs(GameDetails details, SportRule rules, SportScenario sport, ProviderGame game, ProviderSides sides, double progress,
        int periods, List<ScoredPlay> scored)
    {
        if (!rules.HasGamePageTabs)
            return details;
        var stats = details.Stats;
        return details with
        {
            Leaders = Leaders(sport, stats, sides),
            Goalies = sport.Goalies(stats, sides),
            TeamStats = SideStats(sport, game, progress),
            PlayGroups = sport.PlayGroups(game, sides, periods, scored),
            Commentary = sport.Commentary(game, sides, scored),
            Lineups = sport.Lineups(sides),
            Standings = sport.Standings(game, sides),
        };
    }

    /// <summary>The tab parts known before play begins: the Matchup Predictor, and rugby's lineups and table.</summary>
    private static GameDetails WithBeforeStartTabs(GameDetails details, SportRule rules, SportScenario sport, ProviderGame game)
    {
        if (game.Contest is not ProviderSides sides)
            return details;
        return details with
        {
            Predictor = Predictor(rules, game),
            Lineups = sport.Lineups(sides),
            Standings = sport.Standings(game, sides),
        };
    }

    /// <summary>Each side's chance of winning, for a game with ESPN's game-page tabs not yet started.</summary>
    private static GamePredictor? Predictor(SportRule rules, ProviderGame game)
    {
        if (game.Contest is not ProviderSides || !rules.HasGamePageTabs)
            return null;
        var away = Math.Round(25 + Seeded(game.Id, "predictor").NextDouble() * 50, 1);
        return new GamePredictor(away, Math.Round(100 - away, 1));
    }

    /* ───────── Game Leaders, from the box score ───────── */

    private static List<GameLeaderCategory> Leaders(SportScenario sport, IReadOnlyList<GameStatTeam> stats, ProviderSides sides)
    {
        GameLeader? Leader(ProviderTeam team, LeaderCategory category)
        {
            var rows = stats.FirstOrDefault(each => each.Team == team.Abbreviation)?.Sections
                .Where(section => category.Section is null || section.Name == category.Section)
                .SelectMany(section => section.Players.Select(player => (Player: player, section.Columns))) ?? [];
            var best = rows.Where(row => row.Columns.Contains(category.Column))
                .Select(row => (row.Player, row.Columns, Value: Number(row.Player.Values[row.Columns.IndexOf(category.Column)])))
                .Where(row => row.Value > 0).OrderByDescending(row => row.Value).FirstOrDefault();
            if (best.Player is null)
                return null;
            var summary = category.Summary.Where(best.Columns.Contains)
                .Select(column => $"{best.Player.Values[best.Columns.IndexOf(column)]} {column}").ToList();
            return new GameLeader(ShortName(best.Player.Name), best.Player.Position, null,
                best.Player.Values[best.Columns.IndexOf(category.Column)], category.Column, summary.Count > 0 ? string.Join(", ", summary) : null);
        }
        return sport.LeaderCategories.Select(category => new GameLeaderCategory(category.Name, Leader(sides.Away, category), Leader(sides.Home, category)))
            .Where(category => category.Away is not null || category.Home is not null).ToList();
    }

    private static int IndexOf(this IReadOnlyList<string> list, string value) => list.ToList().IndexOf(value);

    private static int Number(string value) =>
        int.TryParse(value.Split('-', '/')[0], CultureInfo.InvariantCulture, out var number) ? number : 0;

    /// <summary>A name as a leader's is written ("C. Okafor").</summary>
    private static string ShortName(string name) => name.Split(' ') is [var first, .. var rest] && rest.Length > 0
        ? $"{first[0]}. {string.Join(' ', rest)}" : name;

    /* ───────── Team Stats ───────── */

    private static List<GameTeamStat> SideStats(SportScenario sport, ProviderGame game, double progress) =>
        sport.TeamStats.Select(stat =>
        {
            string Value(string side)
            {
                var random = Seeded(game.Id, $"{side} team stat {stat.Label}");
                var value = stat.Min + random.NextDouble() * (stat.Max - stat.Min);
                switch (stat.Shape)
                {
                    case TeamStatShape.Made:
                        var attempted = Math.Max(0, (int)Math.Round(value * progress));
                        return $"{(int)Math.Round(attempted * (0.35 + random.NextDouble() * 0.3))}-{attempted}";
                    case TeamStatShape.Percent:
                        return Text((int)Math.Round(value));
                    default:
                        return Text((int)Math.Round(value * progress));
                }
            }
            switch (stat.Shape)
            {
                case TeamStatShape.Share:
                    var away = (int)Math.Round(stat.Min + Seeded(game.Id, $"team stat {stat.Label}").NextDouble() * (stat.Max - stat.Min));
                    return new GameTeamStat(stat.Group, stat.Label, $"{away}%", $"{100 - away}%");
                case TeamStatShape.Time:
                    var played = (int)Math.Round(3600 * progress);
                    var awaySeconds = (int)Math.Round(played * (0.4 + Seeded(game.Id, "possession").NextDouble() * 0.2));
                    return new GameTeamStat(stat.Group, stat.Label, Clock(awaySeconds), Clock(played - awaySeconds));
                default:
                    return new GameTeamStat(stat.Group, stat.Label, Value("away"), Value("home"), stat.Indent);
            }
        }).ToList();

    private static string Clock(int seconds) => $"{seconds / 60}:{seconds % 60:00}";
}
