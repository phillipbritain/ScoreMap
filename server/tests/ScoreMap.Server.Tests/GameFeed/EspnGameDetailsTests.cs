using System.Net;
using System.Net.Http.Json;
using Microsoft.Extensions.Time.Testing;
using ScoreMap.Server.GameFeed;
using ScoreMap.Server.Games;
using ScoreMap.Server.Tests.Support;

namespace ScoreMap.Server.Tests.GameFeed;

public class EspnGameDetailsTests
{
    private static League Football => new() { Key = "football/college-football", Name = "NCAA Football", Sport = Sport.Football };

    [Fact]
    public async Task The_drive_under_way_is_listed_last()
    {
        var provider = Provider(StubHttpHandler.Returning(Fixture("college-football-live-drive.json")));
        var details = await provider.FetchGameDetailsAsync(Football, "401858483", TestContext.Current.CancellationToken);

        var drive = Assert.Single(details!.Drives);
        Assert.Equal(("MD", 3, 24), (drive.Team, drive.Plays, drive.Yards));
    }

    [Fact]
    public async Task Each_drive_carries_its_plays_first_to_last()
    {
        var nfl = new League { Key = "football/nfl", Name = "NFL", Sport = Sport.Football };
        var provider = Provider(StubHttpHandler.Returning(Fixture("nfl-drive-plays.json")));
        var details = await provider.FetchGameDetailsAsync(nfl, "401873107", TestContext.Current.CancellationToken);

        Assert.Equal([("HOU", 8), ("PIT", 7), ("HOU", 13)], details!.Drives.Select(drive => (drive.Team, drive.PlayByPlay.Count)));
        Assert.Equal(new GameDrivePlay("(Shotgun) D.Montgomery up the middle to HST 21 for 2 yards (P.Wilson; A.Highsmith).",
            "Q1 13:38", "1st & 10 at HOU 19", 2, false, false), details.Drives[0].PlayByPlay[0]);
        // A kickoff has no down and distance; the touchdown ends the drive under way.
        var underWay = details.Drives[^1].PlayByPlay;
        Assert.Equal(("Q3 15:00", null), (underWay[0].When, underWay[0].Down));
        Assert.Equal(("Q3 8:46", "1st & Goal at PIT 2", 2, true), (underWay[^1].When, underWay[^1].Down, underWay[^1].Yards, underWay[^1].Scored));
        Assert.Equal("C.Stroud pass short right to M.Klein for 2 yards, TOUCHDOWN.", underWay[^1].Text);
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
        var drive = Assert.Single(details.Drives);
        Assert.Empty(drive.PlayByPlay);
        Assert.Equal(new GameDrive("UL", "Punt", false, 3, 4, "1:28", "UL 25", "UL 29", drive.PlayByPlay)
        {
            StartYard = 25,
            EndYard = 29,
        }, drive);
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

    [Fact]
    public void Football_drive_coordinates_turn_yard_labels_and_the_last_play_into_field_positions()
    {
        Assert.Equal(25, GameDrive.YardsFromOwnGoal("KC 25", "KC"));
        Assert.Equal(65, GameDrive.YardsFromOwnGoal("BUF 35", "KC"));
        Assert.Equal(50, GameDrive.YardsFromOwnGoal("50", "KC"));
        Assert.Null(GameDrive.YardsFromOwnGoal(null, "KC"));

        Assert.Equal(35, GameDrive.LineToGainFromLastPlay(new("Pass", "Q1 10:00", "1st & 10 at KC 25", 9, false, false), 34));
        Assert.Equal(82, GameDrive.LineToGainFromLastPlay(new("Run", "Q1 9:30", "2nd & 6 at BUF 38", 10, false, false), 72));
        Assert.Null(GameDrive.LineToGainFromLastPlay(new("Run", "Q1 9:00", "1st & Goal at BUF 6", 2, false, false), 96));
        Assert.Null(GameDrive.LineToGainFromLastPlay(null, 34));
    }

    private static string Fixture(string filename) =>
        File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "Fixtures", "Espn", filename));

    private static EspnGameFeedProvider Provider(StubHttpHandler handler) =>
        new(new HttpClient(handler) { BaseAddress = new Uri("https://espn.test/sports/") }, new FakeTimeProvider());
}
