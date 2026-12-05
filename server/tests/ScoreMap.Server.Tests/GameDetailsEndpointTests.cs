using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Hosting;
using ScoreMap.Server.GameFeed;
using ScoreMap.Server.Games;
using ScoreMap.Server.Scenarios;
using ScoreMap.Server.Tests.Support;
using static ScoreMap.Server.Tests.Support.TestGames;
using FeedFailure = ScoreMap.Server.Tests.PastEvents.PastEventsTests.FeedFailure;

namespace ScoreMap.Server.Tests;

/// <summary>
/// GET /api/game-details: what a details lookup (see Live/DetailsLookupTests) comes back as, on the real
/// game board or a demo's, and ESPN's direct video links kept only for real events, never a demo's.
/// </summary>
public class GameDetailsEndpointTests
{
    // The server's clock reads 2026-10-04 18:00 UTC; this is 10 PM Friday 2 October, Eastern.
    private static readonly DateTimeOffset FridayLate = new(2026, 10, 3, 2, 0, 0, TimeSpan.Zero);
    private const string OnFriday = "/api/game-details?id=friday-late&league=NFL&day=2026-10-02&timeZone=America/New_York";

    private static readonly GameDetails WithDirectVideo = GameDetails.Empty with
    {
        Videos = [new GameVideo("Touchdown", "https://espn.test/video", 30, Playback: new VideoPlayback("mp4", "https://espn.test/clip.mp4"))],
    };

    private static ScoreMapServer FridayServer()
    {
        var server = new ScoreMapServer();
        server.Feed.SetScoreboard(Nfl, Game("friday-late", Nfl, FridayLate, ProviderStatus.Final, 24, 17, null, 4));
        return server;
    }

    [Theory]
    [InlineData("day=2026-13-01&timeZone=America/New_York")]
    [InlineData("day=2026-10-02")]
    [InlineData("day=2026-10-02&timeZone=Nowhere/Special")]
    public async Task A_bad_day_or_time_zone_is_a_bad_request(string query)
    {
        await using var server = FridayServer();
        using var http = server.CreateClient();

        using var response = await http.GetAsync($"/api/game-details?id=friday-late&league=NFL&{query}", TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Theory]
    [InlineData("/api/game-details?id=friday-late&league=NFL")]
    [InlineData("/api/game-details?id=friday-late&league=Nowhere&day=2026-10-02&timeZone=America/New_York")]
    [InlineData("/api/game-details?id=friday-late&league=NFL&day=2026-10-02&timeZone=America/New_York&demo=true")]
    public async Task An_event_not_found_on_the_board_asked_about_is_not_found(string url)
    {
        await using var server = FridayServer();
        using var http = server.CreateClient();

        using var response = await http.GetAsync(url, TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    [Theory]
    [InlineData(FeedFailure.ErrorStatus)]
    [InlineData(FeedFailure.Timeout)]
    public async Task A_past_event_s_details_are_a_bad_gateway_while_its_league_s_feed_fails(FeedFailure failure)
    {
        await using var server = new ScoreMapServer();
        if (failure == FeedFailure.ErrorStatus) server.Feed.Fail(Nfl);
        else server.Feed.TimeOut(Nfl);
        using var http = server.CreateClient();

        using var response = await http.GetAsync(OnFriday, TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.BadGateway, response.StatusCode);
    }

    [Fact]
    public async Task Details_the_feed_fails_to_send_are_a_bad_gateway()
    {
        await using var server = FridayServer();
        server.Feed.SetDetails("friday-late", null);
        using var http = server.CreateClient();

        using var response = await http.GetAsync(OnFriday, TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.BadGateway, response.StatusCode);
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task A_real_event_s_videos_play_directly_from_ESPN_only_while_that_is_turned_on(bool espnDirect)
    {
        await using var server = FridayServer();
        server.Feed.SetDetails("friday-late", WithDirectVideo);
        await using var app = server.WithWebHostBuilder(builder =>
            builder.UseSetting("Highlights:EspnDirect", espnDirect ? "true" : "false"));
        using var http = app.CreateClient();

        var details = await http.GetFromJsonAsync<GameDetails>(OnFriday, TestContext.Current.CancellationToken);

        var video = Assert.Single(details!.Videos);
        Assert.Equal(espnDirect ? WithDirectVideo.Videos[0].Playback : null, video.Playback);
        Assert.Equal("https://espn.test/video", video.Url);
    }

    [Fact]
    public async Task A_demo_event_s_details_come_from_the_demo_board_and_without_direct_videos()
    {
        await using var server = new ScoreMapServer { Environment = "Production" };
        server.WriteScenario(DemoBoard.Scenario, """
            {
              "games": [
                {
                  "id": "the-game", "league": "NFL", "status": "live", "startsIn": "-1h40m", "clock": "8:12", "period": 3,
                  "home": { "name": "Kansas City Chiefs", "abbreviation": "KC", "score": 21 },
                  "away": { "name": "Buffalo Bills", "abbreviation": "BUF", "score": 10 },
                  "venue": { "name": "Test Ground", "city": "Somewhere", "notInVenueList": true }
                }
              ]
            }
            """);
        server.Feed.SetDetails("the-game", WithDirectVideo);
        using var http = server.CreateClient();
        const string url = "/api/game-details?id=the-game&league=NFL&demo=true";
        var cancellationToken = TestContext.Current.CancellationToken;
        Assert.Equal(HttpStatusCode.NotFound, (await http.GetAsync(url, cancellationToken)).StatusCode);
        await using var demo = await server.ConnectClientAsync(demo: true);
        await demo.NextSnapshotAsync();

        var details = await http.GetFromJsonAsync<GameDetails>(url, cancellationToken);

        Assert.NotEmpty(details!.Videos);
        Assert.All(details.Videos, video => Assert.Null(video.Playback));
    }
}
