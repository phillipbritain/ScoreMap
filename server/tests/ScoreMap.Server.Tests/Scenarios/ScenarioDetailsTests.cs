using Microsoft.Extensions.Time.Testing;
using ScoreMap.Server.GameFeed;
using ScoreMap.Server.Games;
using ScoreMap.Server.Scenarios;
using ScoreMap.Server.Tests.Support;

namespace ScoreMap.Server.Tests.Scenarios;

/// <summary>
/// The event panel's extra detail the scenario feed makes up for its games, watched as the poller asks for
/// each league, every 6 s on the scenario clock, while sixty games play.
/// </summary>
public sealed class ScenarioDetailsTests : IDisposable
{
    private static readonly League[] Leagues = ScenarioPlayTests.Leagues;

    private readonly string _folder = Path.Combine(Path.GetTempPath(), $"scoremap-scenario-details-{Guid.NewGuid():N}");

    public ScenarioDetailsTests() => Directory.CreateDirectory(_folder);

    public void Dispose() => Directory.Delete(_folder, recursive: true);

    /// <summary>Each league's games at each poll, every 6 s of scenario time for <paramref name="length"/>.</summary>
    private List<(League League, IReadOnlyList<ProviderGame> Games)> Watched(TimeSpan length)
    {
        File.WriteAllText(Path.Combine(_folder, "sample.json"),
            """{ "fill": { "count": 60, "group": "worldwide" }, "play": true }""");
        var scenario = ScenarioReader.Read(_folder, "sample", Leagues, ScenarioPlayTests.Venues, ScenarioPlayTests.Teams);
        var clock = new FakeTimeProvider(new DateTimeOffset(2026, 10, 4, 18, 0, 0, TimeSpan.Zero));
        var feed = new ScenarioGameFeedProvider(scenario, clock, Leagues);
        var polls = new List<(League, IReadOnlyList<ProviderGame>)>();
        for (var at = TimeSpan.Zero; at <= length; at += TimeSpan.FromSeconds(6))
        {
            foreach (var league in Leagues)
                polls.Add((league, feed.FetchScoreboardAsync(league.Key, CancellationToken.None).Result));
            clock.Advance(TimeSpan.FromSeconds(6));
        }
        return polls;
    }

    private static IEnumerable<(League League, ProviderGame Game)> Every(List<(League League, IReadOnlyList<ProviderGame> Games)> polls) =>
        polls.SelectMany(poll => poll.Games.Select(game => (poll.League, game)));

    private static int Goals(ProviderGame game) =>
        game.KeyEvents.Count(e => e.Kind is KeyEventKind.Goal or KeyEventKind.PenaltyGoal or KeyEventKind.OwnGoal);

    [Fact]
    public async Task A_past_event_that_has_dropped_out_still_has_its_made_up_details()
    {
        File.WriteAllText(Path.Combine(_folder, "sample.json"), """{ "fill": { "count": 5, "group": "london" }, "play": true }""");
        var scenario = ScenarioReader.Read(_folder, "sample", Leagues, ScenarioPlayTests.Venues, ScenarioPlayTests.Teams);
        var clock = new FakeTimeProvider(new DateTimeOffset(2026, 10, 4, 18, 0, 0, TimeSpan.Zero));
        var feed = new ScenarioGameFeedProvider(scenario, clock, Leagues);
        clock.Advance(TimeSpan.FromHours(4));
        var showing = new List<ProviderGame>();
        var past = new List<(League League, ProviderGame Game)>();
        foreach (var league in Leagues)
        {
            showing.AddRange(await feed.FetchScoreboardAsync(league.Key, CancellationToken.None));
            past.AddRange((await feed.FetchFinalGamesAsync(league.Key, DateTimeOffset.MinValue, DateTimeOffset.MaxValue, CancellationToken.None))
                .Select(game => (league, game)));
        }

        var (droppedLeague, dropped) = past.First(entry => showing.All(game => game.Id != entry.Game.Id));
        var details = await feed.FetchGameDetailsAsync(droppedLeague, dropped.Id, CancellationToken.None);

        Assert.NotNull(details);
        Assert.NotEqual(GameDetails.Empty, details);
        Assert.NotEmpty(details.Broadcasts);
    }

    [Fact]
    public void Every_team_but_crickets_and_rugbys_has_a_record()
    {
        var games = Every(Watched(TimeSpan.Zero)).ToList();

        Assert.All(games.Where(g => g.League.Sport is not (Sport.Cricket or Sport.Rugby)), g =>
        {
            Assert.Matches(@"^\d+-\d+(-\d+)?$", g.Game.Sides().Home.Record);
            Assert.Matches(@"^\d+-\d+(-\d+)?$", g.Game.Sides().Away.Record);
        });
        Assert.All(games.Where(g => g.League.Sport == Sport.Rugby), g =>
            Assert.Equal((null, null), (g.Game.Sides().Home.Record, g.Game.Sides().Away.Record)));
        Assert.All(games.Where(g => g.League.Sport == Sport.Cricket), g =>
            Assert.Equal((null, null), (g.Game.Sides().Home.Record, g.Game.Sides().Away.Record)));
    }

    [Fact]
    public void Some_games_have_a_note_and_most_do_not()
    {
        var games = Every(Watched(TimeSpan.Zero)).Select(g => g.Game).ToList();

        // About one game in six has one: among sixty, none would take a one-in-50,000 seed.
        Assert.Contains(games, g => g.Note is not null);
        Assert.True(games.Count(g => g.Note is null) > games.Count / 2);
    }

    [Fact]
    public void Only_college_teams_are_ranked()
    {
        var games = Every(Watched(TimeSpan.Zero)).Select(g => g.Game).ToList();

        Assert.All(games.Where(g => !g.LeagueKey.Contains("college")), g => Assert.Equal((null, null), (g.Sides().Home.Rank, g.Sides().Away.Rank)));
    }

    [Fact]
    public void A_score_comes_with_a_last_score_by_the_team_whose_score_went_up_when_it_did()
    {
        var polls = Watched(TimeSpan.FromMinutes(10));

        var scores = 0;
        foreach (var byGame in Every(polls).Where(g => g.League.Sport is not (Sport.Soccer or Sport.Rugby or Sport.Cricket)).GroupBy(g => g.Game.Id))
        {
            foreach (var (before, after) in byGame.Zip(byGame.Skip(1)))
            {
                var homeUp = after.Game.Sides().Home.Score > (before.Game.Sides().Home.Score ?? 0);
                var awayUp = after.Game.Sides().Away.Score > (before.Game.Sides().Away.Score ?? 0);
                if (!homeUp && !awayUp || before.Game.Status == ProviderStatus.Scheduled)
                    continue;
                scores++;
                Assert.Equal(homeUp ? after.Game.Sides().Home.Abbreviation : after.Game.Sides().Away.Abbreviation, after.Game.LastScore?.Team);
                Assert.Equal(after.Game.Period, after.Game.LastScore?.Period);
            }
        }
        Assert.True(scores > 10, $"Only {scores} scores in 10 minutes");
    }

    [Fact]
    public void Soccer_lists_a_goal_for_each_in_the_score_in_the_order_they_came_and_the_last_is_the_last_score()
    {
        var soccer = Every(Watched(TimeSpan.FromMinutes(10))).Where(g => g.League.Sport == Sport.Soccer).Select(g => g.Game)
            .Where(g => g.Status != ProviderStatus.Scheduled).ToList();

        Assert.Contains(soccer, g => Goals(g) > 0);
        Assert.All(soccer, game =>
        {
            Assert.Equal((game.Sides().Home.Score ?? 0) + (game.Sides().Away.Score ?? 0), Goals(game));
            var minutes = game.KeyEvents.Select(e => int.Parse(e.Clock!.TrimEnd('\''))).ToList();
            Assert.Equal(minutes.Order(), minutes);
            var lastGoal = game.KeyEvents.LastOrDefault(e => e.Kind is KeyEventKind.Goal or KeyEventKind.PenaltyGoal or KeyEventKind.OwnGoal);
            Assert.Equal((lastGoal?.Team, lastGoal?.Clock), (game.LastScore?.Team, game.LastScore?.Clock));
        });
    }

    [Fact]
    public void Rugby_lists_a_score_for_each_in_the_score_in_the_order_they_came_and_the_last_is_the_last_score()
    {
        var rugby = Every(Watched(TimeSpan.FromMinutes(10))).Where(g => g.League.Sport == Sport.Rugby).Select(g => g.Game)
            .Where(g => g.Status != ProviderStatus.Scheduled).ToList();

        Assert.Contains(rugby, g => g.KeyEvents.Count > 0);
        Assert.All(rugby, game =>
        {
            Assert.Equal(game.Sides().Home.Score ?? 0, RugbyPoints(game, game.Sides().Home.Abbreviation));
            Assert.Equal(game.Sides().Away.Score ?? 0, RugbyPoints(game, game.Sides().Away.Abbreviation));
            var minutes = game.KeyEvents.Select(e => int.Parse(e.Clock!.TrimEnd('\''))).ToList();
            Assert.Equal(minutes.Order(), minutes);
            // Each conversion follows its team's try.
            Assert.All(game.KeyEvents.Select((e, i) => (e, i)).Where(k => k.e.Kind == KeyEventKind.Conversion),
                k => Assert.Equal((KeyEventKind.Try, k.e.Team), (game.KeyEvents[k.i - 1].Kind, game.KeyEvents[k.i - 1].Team)));
            var last = game.KeyEvents.LastOrDefault(e => e.Kind is not (KeyEventKind.YellowCard or KeyEventKind.RedCard));
            Assert.Equal((last?.Team, last?.Clock), (game.LastScore?.Team, game.LastScore?.Clock));
        });
    }

    /// <summary>The points a team's listed scores add up to: 5 a try, 2 a conversion, 3 a penalty or drop goal.</summary>
    private static int RugbyPoints(ProviderGame game, string team) => game.KeyEvents.Where(e => e.Team == team).Sum(e => e.Kind switch
    {
        KeyEventKind.Try => 5,
        KeyEventKind.Conversion => 2,
        KeyEventKind.PenaltyGoal or KeyEventKind.DropGoal => 3,
        _ => 0,
    });

    [Fact]
    public void Situation_only_while_a_game_is_being_played_never_in_soccer_and_in_cricket_only_its_batting_side()
    {
        var games = Every(Watched(TimeSpan.FromMinutes(2))).ToList();

        Assert.Contains(games, g => g.Game.Situation is not null);
        Assert.All(games.Where(g => g.Game.Situation is not null), g =>
        {
            Assert.Equal(ProviderStatus.InProgress, g.Game.Status);
            Assert.NotEqual(Sport.Soccer, g.League.Sport);
            // A break keeps a situation only in football after the 1st or 3rd quarter, where play carries over.
            if (g.Game.Phase == ProviderPeriodPhase.Break)
                Assert.Equal((Sport.Football, true), (g.League.Sport, g.Game.Period is 1 or 3));
        });
        var cricket = games.Where(g => g.League.Sport == Sport.Cricket && g.Game.Situation is not null).ToList();
        Assert.NotEmpty(cricket);
        Assert.All(cricket, g =>
        {
            var batting = new[] { g.Game.Sides().Home, g.Game.Sides().Away }.Single(team => team.Innings?.Overs is not null);
            Assert.Equal(new ProviderSituation(null, Possession: batting.Abbreviation), g.Game.Situation);
        });
    }

    [Fact]
    public void Baseball_situation_names_a_hitter_from_the_batting_side_and_a_pitcher_from_the_other_each_in_their_box_score()
    {
        var baseball = Every(Watched(TimeSpan.FromMinutes(2)))
            .Where(g => g.League.Sport == Sport.Baseball && g.Game.Situation?.Batter is not null).ToList();

        Assert.NotEmpty(baseball);
        Assert.All(baseball, g =>
        {
            var (home, away) = (g.Game.Sides().Home, g.Game.Sides().Away);
            var (batting, fielding) = g.Game.Phase == ProviderPeriodPhase.InningBottom ? (home, away) : (away, home);
            var (batter, pitcher) = (g.Game.Situation!.Batter!, g.Game.Situation.Pitcher!);
            Assert.Equal((batting.Abbreviation, fielding.Abbreviation), (batter.Team, pitcher.Team));
            var details = ScenarioEventDetails.For(g.League, g.Game);
            var boxScore = details.Stats;
            IEnumerable<(string, string?)> Listed(ProviderTeam team, string section) => boxScore.Single(each => each.Team == team.Abbreviation)
                .Sections.Single(each => each.Name == section).Players.Select(player => (player.Name, player.Position));
            Assert.Contains((batter.Name, batter.Position), Listed(batting, "Hitting"));
            Assert.Contains((pitcher.Name, pitcher.Position), Listed(fielding, "Pitching"));
            Assert.Equal(2, details.AtBat.Count);
            Assert.Equal(("At bat", batter.Name, batting.Abbreviation), (details.AtBat[0].Role, details.AtBat[0].Name, details.AtBat[0].Team));
            Assert.Contains(details.AtBat[0].Stats, stat => stat.Label == "HR");
            Assert.Equal(("Pitching", pitcher.Name, fielding.Abbreviation), (details.AtBat[1].Role, details.AtBat[1].Name, details.AtBat[1].Team));
            Assert.Contains(details.AtBat[1].Stats, stat => stat.Label == "ERA");
        });
    }

    [Fact]
    public void Cricket_scores_once_started_but_has_no_last_score_or_key_events()
    {
        var cricket = Every(Watched(TimeSpan.FromMinutes(5))).Where(g => g.League.Sport == Sport.Cricket).ToList();
        var started = cricket.Where(g => g.Game.Status is ProviderStatus.InProgress or ProviderStatus.Final).ToList();

        Assert.Contains(started, g => g.Game.Sides().Home.Score > 0 || g.Game.Sides().Away.Score > 0);
        Assert.All(cricket, g => Assert.Equal((null, 0), (g.Game.LastScore, g.Game.KeyEvents.Count)));
    }
}
