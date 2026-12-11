using System.Text.RegularExpressions;
using Microsoft.Extensions.Time.Testing;
using ScoreMap.Server.GameFeed;
using ScoreMap.Server.Games;
using ScoreMap.Server.Sports;
using ScoreMap.Server.Scenarios;
using ScoreMap.Server.Tests.Support;

namespace ScoreMap.Server.Tests.Sports;

/// <summary>
/// Football in a scenario keeps its situation (down and distance, side in possession) through a quarter break the ball
/// carries over, and has a down at every play but the extra point after a touchdown.
/// </summary>
public sealed class FootballScenarioTests
{
    /// <summary>A Live NFL game between KC (home) and LV (away), at a break after the given quarter.</summary>
    private static string AtBreakAfter(int quarter) => $$"""
        {
          "games": [ { "id": "chiefs-raiders", "league": "NFL",
                       "home": { "name": "Kansas City Chiefs", "abbreviation": "KC", "score": 24 },
                       "away": { "name": "Las Vegas Raiders", "abbreviation": "LV", "score": 20 },
                       "venue": { "name": "Arrowhead Stadium", "city": "Kansas City" },
                       "startsIn": "-2h", "status": "live", "period": {{quarter}}, "phase": "break" } ]
        }
        """;

    /// <summary>A Live NFL game between KC (home) and LV (away) in the 1st quarter, first seen at the given score.</summary>
    private static string PlayingAt(int home, int away) => $$"""
        {
          "games": [ { "id": "chiefs-raiders", "league": "NFL",
                       "home": { "name": "Kansas City Chiefs", "abbreviation": "KC", "score": {{home}} },
                       "away": { "name": "Las Vegas Raiders", "abbreviation": "LV", "score": {{away}} },
                       "venue": { "name": "Arrowhead Stadium", "city": "Kansas City" },
                       "startsIn": "-1h", "status": "live", "clock": "1:14", "period": 1 } ]
        }
        """;

    private static async Task<Game> ReceivedAsync(string scenario)
    {
        await using var server = new ScoreMapServer { Scenario = "test" };
        server.WriteScenario("test", scenario);
        await using var client = await server.ConnectClientAsync();
        return Assert.Single(await client.NextSnapshotAsync(), game => game.Id == "chiefs-raiders");
    }

    [Theory]
    [InlineData(1)]
    [InlineData(3)]
    public async Task A_quarter_break_keeps_the_down_and_distance_and_side_in_possession(int quarter)
    {
        var game = await ReceivedAsync(AtBreakAfter(quarter));

        Assert.Contains(game.Situation?.Possession, new[] { "KC", "LV" });
        Assert.Matches(@"^(1st|2nd|3rd|4th) & (\d+|Goal) at ((KC|LV) \d+|50)$", game.Situation?.DownAndDistance);
    }

    [Fact]
    public async Task Halftime_has_no_side_in_possession()
    {
        var game = await ReceivedAsync(AtBreakAfter(2));

        Assert.Null(game.Situation);
    }

    [Fact]
    public async Task The_minute_a_touchdown_is_scored_has_the_extra_point_and_no_down()
    {
        var game = await ReceivedAsync(PlayingAt(7, 0));

        Assert.Null(game.Situation?.DownAndDistance);
        Assert.Contains("extra point is GOOD", game.Situation?.LastPlay);
    }

    [Fact]
    public async Task The_minute_a_field_goal_is_scored_has_a_down()
    {
        var game = await ReceivedAsync(PlayingAt(3, 0));

        Assert.Matches(@"^(1st|2nd|3rd|4th) & (\d+|Goal) at ((KC|LV) \d+|50)$", game.Situation?.DownAndDistance);
    }

    private static readonly League Nfl = new() { Key = "football/nfl", Name = "NFL", Sport = Sport.Football };

    private sealed class ReplayFixture(int period, string clock, params ScenarioChange[] changes)
    {
        public readonly FakeTimeProvider Time = new();
        private readonly Scenario _scenario = new("football", [new ScenarioGame("the-game", Nfl.Key, TimeSpan.Zero,
            new ProviderSides(new("KC", "Kansas City Chiefs", null, 0), new("BUF", "Buffalo Bills", null, 0)),
            new("Arrowhead", "Kansas City", null, null), ProviderStatus.InProgress, clock, period, ProviderPeriodPhase.Playing)],
            new ScenarioTimeline(TimeSpan.FromHours(2), changes));
        private ScenarioGameFeedProvider? _feed;

        public async Task<(ProviderGame Game, GameDetails Details)> Read(bool detailsFirst)
        {
            _feed ??= new(_scenario, Time, [Nfl]);
            var token = TestContext.Current.CancellationToken;
            Task<GameDetails?> Details() => _feed.FetchGameDetailsAsync(Nfl, "the-game", token);
            var details = detailsFirst ? await Details() : null;
            var game = Assert.Single(await _feed.FetchScoreboardAsync(Nfl.Key, token));
            return (game, details ?? (await Details())!);
        }
    }

    private static void MatchesOpenDrive(ProviderGame game, GameDetails details)
    {
        var drive = details.Drives[^1];
        Assert.Null(drive.Outcome);
        var situation = Assert.IsType<ProviderSituation>(game.Situation);
        var last = drive.PlayByPlay[^1];
        Assert.Equal((drive.Team, last.Text), (situation.Possession, situation.LastPlay));

        // The drive lists the down before the snap. The Situation shows the down after the gain.
        var before = Regex.Match(last.Down!, @"^(1st|2nd|3rd) & (\d+|Goal) at ");
        Assert.True(before.Success, last.Down);
        var goal = before.Groups[2].Value == "Goal";
        var remaining = goal ? 0 : int.Parse(before.Groups[2].Value) - last.Yards!.Value;
        var next = !goal && remaining <= 0 ? "1st" : before.Groups[1].Value switch
        {
            "1st" => "2nd", "2nd" => "3rd", _ => "4th",
        };
        var spot = drive.End!.Split(' ');
        var goalToGo = spot.Length == 2 && spot[0] != drive.Team && int.Parse(spot[1]) <= 10;
        var distance = goal || (next == "1st" && goalToGo) ? "Goal" : next == "1st" ? "10" : remaining.ToString();
        Assert.Equal($"{next} & {distance} at {drive.End}", situation.DownAndDistance);
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task The_situation_follows_the_open_drive_through_a_change_of_possession(bool detailsFirst)
    {
        // Q3 8:12 is where the board used to put the ball at KC 42 and Gamecast at KC 11.
        var changes = Enumerable.Range(1, 48).Select(i =>
        {
            var elapsed = 900 - 492 + 25 * i;
            var left = TimeSpan.FromSeconds(900 - elapsed % 900);
            return new ScenarioChange(TimeSpan.FromMinutes(i), "the-game", Period: 3 + elapsed / 900, Clock: $"{left.Minutes}:{left.Seconds:00}");
        }).ToArray();
        var fixture = new ReplayFixture(3, "8:12", changes);
        var possession = new HashSet<string>();
        for (var i = 0; i <= changes.Length; i++)
        {
            var (game, details) = await fixture.Read(detailsFirst);
            MatchesOpenDrive(game, details);
            possession.Add(details.Drives[^1].Team);
            if (possession.Count == 2)
                break;
            fixture.Time.Advance(TimeSpan.FromMinutes(1));
        }
        Assert.Equal(2, possession.Count);
    }

    [Theory]
    [InlineData(1, true)]
    [InlineData(1, false)]
    [InlineData(3, true)]
    [InlineData(3, false)]
    public async Task A_quarter_break_carries_over_possession_spot_and_down_from_before_the_break(int period, bool detailsFirst)
    {
        var fixture = new ReplayFixture(period, "0:10",
            new(TimeSpan.FromMinutes(1), "the-game", Clock: "0:00", Phase: ProviderPeriodPhase.Break),
            new(TimeSpan.FromMinutes(2), "the-game", Period: period + 1, Clock: "15:00", Phase: ProviderPeriodPhase.Playing));
        var (beforeBreak, beforeDetails) = await fixture.Read(detailsFirst);
        MatchesOpenDrive(beforeBreak, beforeDetails);

        fixture.Time.Advance(TimeSpan.FromMinutes(1));
        var (atBreak, breakDetails) = await fixture.Read(detailsFirst);
        MatchesOpenDrive(atBreak, breakDetails);
        Assert.Equal(beforeBreak.Situation, atBreak.Situation);

        fixture.Time.Advance(TimeSpan.FromMinutes(1));
        var (resumed, resumedDetails) = await fixture.Read(detailsFirst);
        MatchesOpenDrive(resumed, resumedDetails);
        var nextSnap = resumedDetails.Drives.SelectMany(d => d.PlayByPlay.Select(p => (d.Team, Play: p)))
            .First(p => p.Play.When == $"Q{period + 1} 15:00");
        Assert.Equal((atBreak.Situation!.Possession, atBreak.Situation.DownAndDistance), (nextSnap.Team, nextSnap.Play.Down));
    }

    [Theory]
    [InlineData(1)]
    [InlineData(3)]
    public async Task The_break_replays_the_last_snap_even_if_the_previous_poll_was_earlier(int period)
    {
        var fixture = new ReplayFixture(period, "3:10",
            new(TimeSpan.FromMinutes(1), "the-game", Clock: "0:00", Phase: ProviderPeriodPhase.Break),
            new(TimeSpan.FromMinutes(2), "the-game", Period: period + 1, Clock: "15:00", Phase: ProviderPeriodPhase.Playing));
        await fixture.Read(false);
        fixture.Time.Advance(TimeSpan.FromMinutes(1));
        var (atBreak, details) = await fixture.Read(true);
        MatchesOpenDrive(atBreak, details);
        fixture.Time.Advance(TimeSpan.FromMinutes(1));
        var resumed = await fixture.Read(false);
        var nextSnap = resumed.Details.Drives.SelectMany(d => d.PlayByPlay.Select(p => (d.Team, Play: p)))
            .First(p => p.Play.When == $"Q{period + 1} 15:00");
        Assert.Equal((atBreak.Situation!.Possession, atBreak.Situation.DownAndDistance), (nextSnap.Team, nextSnap.Play.Down));
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task Halftime_ends_the_drive_and_clears_the_situation(bool detailsFirst)
    {
        var fixture = new ReplayFixture(2, "0:10",
            new(TimeSpan.FromMinutes(1), "the-game", Clock: "0:00", Phase: ProviderPeriodPhase.Break),
            new(TimeSpan.FromMinutes(2), "the-game", Period: 3, Clock: "15:00", Phase: ProviderPeriodPhase.Playing));
        await fixture.Read(detailsFirst);
        fixture.Time.Advance(TimeSpan.FromMinutes(1));
        var (game, details) = await fixture.Read(detailsFirst);
        Assert.Null(game.Situation);
        Assert.Equal("End of Half", details.Drives[^1].Outcome);

        fixture.Time.Advance(TimeSpan.FromMinutes(1));
        var (secondHalf, secondHalfDetails) = await fixture.Read(detailsFirst);
        MatchesOpenDrive(secondHalf, secondHalfDetails);
        Assert.Equal(details.Drives.Count + 1, secondHalfDetails.Drives.Count);
        Assert.NotEqual(details.Drives[^1].Team, secondHalfDetails.Drives[^1].Team);
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task Only_the_scored_plays_end_scoring_drives_at_their_clocks(bool detailsFirst)
    {
        var fixture = new ReplayFixture(1, "15:00",
            new(TimeSpan.FromMinutes(1), "the-game", HomeScore: 7, Clock: "8:12"),
            new(TimeSpan.FromMinutes(2), "the-game", Clock: "8:01"),
            new(TimeSpan.FromMinutes(3), "the-game", Clock: "7:59"),
            new(TimeSpan.FromMinutes(4), "the-game", AwayScore: 3, Period: 2, Clock: "12:31"));
        await fixture.Read(detailsFirst);
        for (var i = 1; i <= 4; i++)
        {
            fixture.Time.Advance(TimeSpan.FromMinutes(1));
            var (game, details) = await fixture.Read(detailsFirst);
            var scores = details.Drives.Where(d => d.Scored).Select(d => (d.Team, Outcome: d.Outcome!, When: d.PlayByPlay[^1].When!)).ToList();
            Assert.Equal(i < 4 ? [("KC", "Touchdown", "Q1 8:12")] :
                new[] { ("KC", "Touchdown", "Q1 8:12"), ("BUF", "Field Goal", "Q2 12:31") }, scores);
            Assert.Equal(scores.Select(s => (s.Team, s.When)), details.Scoring.Select(s => (s.Team, s.When!)));
            Assert.Equal(i < 4 ? [(7, 0)] : new[] { (7, 0), (7, 3) },
                details.Scoring.Select(s => (s.HomeScore!.Value, s.AwayScore!.Value)));
            var latest = details.Scoring[^1];
            Assert.Equal((latest.Team, latest.Text, latest.When), (game.LastScore?.Team, game.LastScore?.Text,
                game.LastScore is { } last ? SportRules.For(Nfl.Sport).When(last, Nfl) : null));
            if (i < 3)
            {
                Assert.Contains("extra point is GOOD", game.Situation?.LastPlay);
                Assert.Null(game.Situation?.DownAndDistance);
                var open = details.Drives[^1];
                Assert.Null(open.Outcome);
                Assert.NotEmpty(open.PlayByPlay);
                Assert.Equal(open.Plays, open.PlayByPlay.Count);
                Assert.Equal(open.Yards, open.PlayByPlay.Sum(p => p.Yards));
            }
            else
                MatchesOpenDrive(game, details);
        }
    }
}
