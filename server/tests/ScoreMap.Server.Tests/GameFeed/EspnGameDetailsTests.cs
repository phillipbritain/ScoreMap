using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Microsoft.Extensions.Time.Testing;
using ScoreMap.Server.GameFeed;
using ScoreMap.Server.Games;
using ScoreMap.Server.Tests.Support;

namespace ScoreMap.Server.Tests.GameFeed;

public class EspnGameDetailsTests
{
    private static League Football => new() { Key = "football/college-football", Name = "NCAA Football", Sport = Sport.Football };

    [Fact]
    public async Task The_live_drive_uses_the_latest_plays_spot_and_next_down()
    {
        var provider = Provider(StubHttpHandler.Returning(Fixture("college-football-live-drive.json")));
        var details = await provider.FetchGameDetailsAsync(Football, "401858483", TestContext.Current.CancellationToken);

        var chart = Assert.IsType<GameDriveChart>(details?.DriveChart);
        Assert.Equal(new GameDriveChart("40185848312", new GameDrive("MD", null, false, 3, 24, "0:00", "MD 25", "MD 49"),
            StartYard: 25, BallYard: 49, BallOn: "MD 49", Down: "2nd & 7", LastPlay: new(46, 49),
            AwayColor: "#ce1126", HomeColor: "#ba0c2f"), chart);
        Assert.Single(details!.Drives);
    }

    [Fact]
    public async Task A_touchdown_keeps_the_scoring_play_and_goal_line_through_a_penalty_on_the_try()
    {
        var provider = Provider(StubHttpHandler.Returning(Fixture("college-football-live-touchdown.json")));
        var details = await provider.FetchGameDetailsAsync(Football, "401858483", TestContext.Current.CancellationToken);

        var chart = Assert.IsType<GameDriveChart>(details?.DriveChart);
        Assert.Equal("Touchdown", chart.Drive.Outcome);
        Assert.Null(chart.Down);
        Assert.Equal((36, 0, "MD 0"), (chart.StartYard, chart.BallYard, chart.BallOn));
        Assert.Equal(new GameDrivePlay(33, 0), chart.LastPlay);
    }

    [Fact]
    public async Task An_interception_ends_the_drive_at_the_offenses_spot_and_keeps_the_returns_arc()
    {
        var provider = Provider(StubHttpHandler.Returning(Fixture("college-football-interception.json")));
        var details = await provider.FetchGameDetailsAsync(Football, "401858467", TestContext.Current.CancellationToken);

        var chart = Assert.IsType<GameDriveChart>(details?.DriveChart);
        Assert.Equal("Interception", chart.Drive.Outcome);
        Assert.Equal((25, 25, "ND 25"), (chart.StartYard, chart.BallYard, chart.BallOn));
        Assert.Equal(new GameDrivePlay(25, 31), chart.LastPlay);
    }

    [Fact]
    public async Task Between_drives_the_chart_keeps_the_last_result_and_the_offenses_end_spot()
    {
        var provider = Provider(StubHttpHandler.Returning(Fixture("nfl-summary-drives.json")));

        var details = await provider.FetchGameDetailsAsync(Football, "401873081", TestContext.Current.CancellationToken);

        var chart = Assert.IsType<GameDriveChart>(details?.DriveChart);
        Assert.Equal("Punt", chart.Drive.Outcome);
        Assert.Null(chart.Down);
        Assert.Equal((38, 44, "CHI 44"), (chart.StartYard, chart.BallYard, chart.BallOn));
        Assert.Equal(new GameDrivePlay(44, 90), chart.LastPlay);
    }

    [Fact]
    public async Task A_drive_without_a_play_spot_falls_back_to_its_own_end()
    {
        var summary = JsonNode.Parse(Fixture("nfl-summary-drives.json"))!;
        var drives = summary["drives"]!;
        var current = drives["previous"]![0]!.DeepClone();
        current["displayResult"] = "In Progress";
        current["plays"] = new JsonArray();
        drives["current"] = current;
        drives["previous"] = new JsonArray();
        var provider = Provider(StubHttpHandler.Returning(summary.ToJsonString()));

        var details = await provider.FetchGameDetailsAsync(Football, "401873081", TestContext.Current.CancellationToken);

        var chart = Assert.IsType<GameDriveChart>(details?.DriveChart);
        Assert.Null(chart.Drive.Outcome);
        Assert.Null(chart.LastPlay);
        Assert.Equal((44, "CHI 44"), (chart.BallYard, chart.BallOn));
    }

    [Fact]
    public async Task Game_details_endpoint_looks_up_only_games_on_the_board()
    {
        const string scoreboard = """
            {"events":[{"id":"401761625","date":"2026-10-04T17:00:00Z","competitions":[
              {"venue":{"fullName":"Bridgeforth Stadium","address":{"city":"Harrisonburg","state":"VA","country":"USA"}},
               "competitors":[
                 {"homeAway":"home","team":{"abbreviation":"JMU","displayName":"James Madison"},"score":"24"},
                 {"homeAway":"away","team":{"abbreviation":"UL","displayName":"Louisiana"},"score":"14"}],
               "status":{"period":4,"type":{"name":"STATUS_IN_PROGRESS","state":"in"}}}]}]}
            """;
        var handler = new StubHttpHandler(request => request.RequestUri!.AbsolutePath switch
        {
            "/sports/football/college-football/scoreboard" => scoreboard,
            "/sports/football/college-football/summary" => Fixture("college-football-game-details.json"),
            _ => "{}",
        });
        await using var server = new ScoreMapServer { FeedProvider = Provider(handler) };
        await using var viewer = await server.ConnectClientAsync();
        Assert.Contains(await viewer.NextSnapshotAsync(), game => game.Id == "401761625");
        using var http = server.CreateClient();
        var cancellationToken = TestContext.Current.CancellationToken;

        using var missing = await http.GetAsync("/api/game-details?id=999&league=NCAA%20Football", cancellationToken);
        Assert.Equal(HttpStatusCode.NotFound, missing.StatusCode);
        lock (handler.Requests)
            Assert.DoesNotContain(handler.Requests, request => request.RequestUri!.AbsolutePath.EndsWith("/summary"));

        var details = await http.GetFromJsonAsync<GameDetails>("/api/game-details?id=401761625&league=NCAA%20Football", cancellationToken);

        Assert.NotNull(details);
        Assert.Equal("ESPN2", Assert.Single(details.Broadcasts));
    }

    [Fact]
    public async Task Selected_football_game_carries_period_scores_scoring_drives_stats_videos_and_broadcasts()
    {
        var handler = StubHttpHandler.Returning(Fixture("college-football-game-details.json"));
        var provider = Provider(handler);
        var cancellationToken = TestContext.Current.CancellationToken;

        var details = await provider.FetchGameDetailsAsync(Football, "401761625", cancellationToken);

        Assert.NotNull(details);
        Assert.Equal(("24", "14"), (details.HomeTotal, details.AwayTotal));
        Assert.Equal(new GamePeriodScore("Q2", "7", "14"), details.PeriodScores[1]);
        Assert.Equal(new GameScoringPlay("UL", "Brock Chappell 5 Yd pass from Lunch Winfield (Tony Sterner Kick)",
            "Q2 8:33", 0, 7), details.Scoring[0]);
        Assert.Equal(new GameDrive("UL", "Punt", false, 3, 4, "1:28", "UL 25", "UL 29"), Assert.Single(details.Drives));
        var passing = Assert.Single(details.Stats.Single(team => team.Team == "UL").Sections);
        Assert.Equal("C/ATT", passing.Columns[0]);
        Assert.Equal("Lunch Winfield", Assert.Single(passing.Players).Name);
        Assert.Equal("https://www.espn.com/video/clip?id=46563597", Assert.Single(details.Videos).Url);
        Assert.Equal("ESPN2", Assert.Single(details.Broadcasts));

        Assert.Same(details, await provider.FetchGameDetailsAsync(Football, "401761625", cancellationToken));
        Assert.Equal("/sports/football/college-football/summary?event=401761625",
            Assert.Single(handler.Requests).RequestUri!.PathAndQuery);
    }

    [Theory]
    [InlineData(Sport.Baseball, "baseball/mlb", "mlb-summary.json", "PHI", "Top 10th", "Bohm homered to right (357 feet).")]
    [InlineData(Sport.Basketball, "basketball/nba", "nba-summary.json", "ATL", "Q4 1.8",
        "Nickeil Alexander-Walker makes 22-foot three point jumper (Jalen Johnson assists)")]
    [InlineData(Sport.Hockey, "hockey/mens-college-hockey", "college-hockey-summary.json", "DEN", "P3 14:08",
        "Even Strength Goal Scored by Kyle Chyzowski assisted by Boston Buckberger and Garrett Brown")]
    public async Task Scoring_uses_the_marked_plays_and_each_sports_clock(
        Sport sport, string key, string fixture, string team, string when, string text)
    {
        var provider = Provider(StubHttpHandler.Returning(Fixture(fixture)));
        var league = new League { Name = key, Key = key, Sport = sport };

        var details = await provider.FetchGameDetailsAsync(league, "1", TestContext.Current.CancellationToken);

        Assert.NotNull(details);
        Assert.Equal((team, when, text), (details.Scoring[^1].Team, details.Scoring[^1].When, details.Scoring[^1].Text));
        Assert.Empty(details.Drives);
    }

    [Fact]
    public async Task ESPN_details_return_direct_media_for_eligible_clips_and_keep_expired_clips_as_links()
    {
        const string summary = """
            {"videos":[
              {"headline":"Eligible clip","originalPublishDate":"2025-01-01T12:00:00Z",
               "thumbnail":"https://a.espncdn.com/clip.jpg","links":{
                 "web":{"href":"https://www.espn.com/video/clip/_/id/1"},
                 "source":{"href":"https://espnmedia-cdn.akamaized.net/espn/media/clip.mp4"}}},
              {"headline":"Expired clip","timeRestrictions":{"expirationDate":"1999-01-01T00:00:00Z"},"links":{
                 "web":{"href":"https://www.espn.com/video/clip/_/id/2"},
                 "source":{"href":"https://espnmedia-cdn.akamaized.net/espn/media/old.mp4"}}}
            ]}
            """;
        var provider = Provider(StubHttpHandler.Returning(summary));

        var details = await provider.FetchGameDetailsAsync(Football, "1", TestContext.Current.CancellationToken);

        Assert.NotNull(details);
        Assert.Collection(details.Videos,
            video =>
            {
                Assert.Equal(new VideoPlayback("mp4", "https://espnmedia-cdn.akamaized.net/espn/media/clip.mp4"), video.Playback);
                Assert.Equal(new DateTimeOffset(2025, 1, 1, 12, 0, 0, TimeSpan.Zero), video.PublishedAt);
                Assert.Equal("https://a.espncdn.com/clip.jpg", video.ThumbnailUrl);
            },
            video =>
            {
                Assert.Equal("https://www.espn.com/video/clip/_/id/2", video.Url);
                Assert.Null(video.Playback);
            });
    }

    [Fact]
    public async Task Feed_error_does_not_break_the_scoreboard_or_reuse_another_games_details()
    {
        var handler = StubHttpHandler.Serving(
            ("https://espn.test/sports/football/college-football/summary?event=401761625", Fixture("college-football-game-details.json")),
            ("https://espn.test/sports/football/college-football/summary?event=404", StubHttpHandler.ServerError));
        var provider = Provider(handler);
        var cancellationToken = TestContext.Current.CancellationToken;

        Assert.NotNull(await provider.FetchGameDetailsAsync(Football, "401761625", cancellationToken));
        Assert.Null(await provider.FetchGameDetailsAsync(Football, "404", cancellationToken));
        Assert.Same(GameDetails.Empty, await provider.FetchGameDetailsAsync(Football, "scenario-game", cancellationToken));
        Assert.Equal(2, handler.Requests.Count);
    }

    private static string Fixture(string filename) =>
        File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "Fixtures", "Espn", filename));

    private static EspnGameFeedProvider Provider(StubHttpHandler handler) =>
        new(new HttpClient(handler) { BaseAddress = new Uri("https://espn.test/sports/") }, new FakeTimeProvider());
}
