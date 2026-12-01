using System.Net;
using System.Net.Http.Json;
using Microsoft.Extensions.DependencyInjection;
using ScoreMap.Server.GameFeed;
using ScoreMap.Server.Games;
using ScoreMap.Server.Live;
using ScoreMap.Server.Scenarios;
using ScoreMap.Server.Tests.Support;
using static ScoreMap.Server.Tests.Support.TestGames;

namespace ScoreMap.Server.Tests.PastEvents;

/// <summary>
/// Past events (ADR-0034): a picked day's Final events, by the viewer's own day, fetched from the feed when
/// a viewer asks, and their event panels' details.
/// </summary>
public class PastEventsTests
{
    private const string Nba = "basketball/test-nba";

    // The server's clock reads 2026-10-04 18:00 UTC.
    private static readonly DateTimeOffset SaturdayEvening = new(2026, 10, 3, 2, 0, 0, TimeSpan.Zero); // 10 PM Friday Eastern

    private static ProviderGame Final(string id, DateTimeOffset start, string leagueKey = Nfl) =>
        Game(id, leagueKey, start, ProviderStatus.Final, 24, 17, null, 4);

    private static async Task<IReadOnlyList<Game>> PastEventsAsync(ScoreMapServer server, string query)
    {
        using var http = server.CreateClient();
        var games = await http.GetFromJsonAsync<List<Game>>($"/api/past-events?{query}", TestContext.Current.CancellationToken);
        return games!;
    }

    [Fact]
    public async Task A_day_s_events_are_those_Final_that_started_on_it_in_the_viewer_s_time_zone()
    {
        await using var server = new ScoreMapServer();
        server.Feed.SetScoreboard(Nfl,
            Final("friday-late", SaturdayEvening),
            Final("friday-afternoon", new DateTimeOffset(2026, 10, 2, 18, 0, 0, TimeSpan.Zero)),
            Game("saturday-live", Nfl, SaturdayEvening.AddHours(1), ProviderStatus.InProgress, 7, 3, "4:00", 2));

        var london = await PastEventsAsync(server, "day=2026-10-03&timeZone=Europe/London");
        var newYork = await PastEventsAsync(server, "day=2026-10-02&timeZone=America/New_York");

        // A 10 PM Eastern game is on Saturday in London, on Friday in New York.
        var game = Assert.Single(london);
        Assert.Equal(("friday-late", GameStatus.Final, "24"), (game.Id, game.Status, game.Sides().Home.Score));
        Assert.Equal(["friday-afternoon", "friday-late"], newYork.Select(g => g.Id).Order());
        // London's Saturday is from 23:00 UTC the day before, in summer time.
        Assert.Contains((Nfl, new DateTimeOffset(2026, 10, 2, 23, 0, 0, TimeSpan.Zero), new DateTimeOffset(2026, 10, 3, 23, 0, 0, TimeSpan.Zero)),
            server.Feed.FinalGamesAsked);
    }

    [Fact]
    public async Task Every_league_is_asked_and_a_past_event_comes_with_its_venue_placed()
    {
        await using var server = new ScoreMapServer();
        server.AddLeague(Nba, "NBA", "Basketball");
        server.Feed.SetScoreboard(Nfl, Final("nfl", SaturdayEvening) with { Venue = new ProviderVenue("Arrowhead Stadium", "Kansas City", "MO", "USA") });
        server.Feed.SetScoreboard(Nba, Final("nba", SaturdayEvening, Nba));
        server.Places.Add("Arrowhead Stadium, Kansas City", new Coordinates(39.05, -94.48));

        var games = await PastEventsAsync(server, "day=2026-10-02&timeZone=America/New_York");

        Assert.Equal(["nba", "nfl"], games.Select(g => g.Id).Order());
        var nfl = games.Single(g => g.Id == "nfl");
        Assert.Equal((39.05, -94.48), (nfl.Venue.Latitude, nfl.Venue.Longitude));
    }

    public enum FeedFailure { ErrorStatus, Timeout }

    [Theory]
    [InlineData(FeedFailure.ErrorStatus)]
    [InlineData(FeedFailure.Timeout)]
    public async Task A_league_whose_feed_fails_is_left_out_and_the_others_still_come(FeedFailure failure)
    {
        await using var server = new ScoreMapServer();
        server.AddLeague(Nba, "NBA", "Basketball");
        server.Feed.SetScoreboard(Nba, Final("nba", SaturdayEvening, Nba));
        if (failure == FeedFailure.ErrorStatus) server.Feed.Fail(Nfl);
        else server.Feed.TimeOut(Nfl);

        var games = await PastEventsAsync(server, "day=2026-10-02&timeZone=America/New_York");

        Assert.Equal("nba", Assert.Single(games).Id);
    }

    [Fact]
    public async Task A_viewer_who_stops_waiting_stops_the_fetch()
    {
        await using var server = new ScoreMapServer();
        server.Feed.Hold(Nfl);
        var board = server.Services.GetRequiredService<RunningGameBoard>();
        using var leaving = new CancellationTokenSource();

        var fetch = board.FetchPastEventsAsync(SaturdayEvening.AddHours(-12), SaturdayEvening.AddHours(12), leaving.Token);
        await server.Feed.WaitForFetchesAsync(Nfl, 1);
        await leaving.CancelAsync();

        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => fetch);
        await server.Feed.HeldFetchCanceledAsync();
    }

    [Fact]
    public async Task A_day_still_to_come_has_none_and_the_feed_is_not_asked()
    {
        await using var server = new ScoreMapServer();

        Assert.Empty(await PastEventsAsync(server, "day=2026-10-06&timeZone=America/New_York"));
        Assert.Empty(server.Feed.FinalGamesAsked);
    }

    [Theory]
    [InlineData("day=2026-13-01&timeZone=America/New_York")]
    [InlineData("day=2026-10-02&timeZone=Nowhere/Special")]
    [InlineData("day=2026-10-02")]
    [InlineData("timeZone=America/New_York")]
    public async Task A_bad_day_or_time_zone_is_a_bad_request(string query)
    {
        await using var server = new ScoreMapServer();
        using var http = server.CreateClient();

        var response = await http.GetAsync($"/api/past-events?{query}", TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task A_past_event_s_panel_gets_its_details_though_it_is_not_on_the_board()
    {
        await using var server = new ScoreMapServer();
        server.Feed.SetScoreboard(Nfl, Final("friday-late", SaturdayEvening));
        using var http = server.CreateClient();
        const string day = "day=2026-10-02&timeZone=America/New_York";

        var past = await http.GetAsync($"/api/game-details?id=friday-late&league=NFL&{day}", TestContext.Current.CancellationToken);
        var otherDay = await http.GetAsync("/api/game-details?id=friday-late&league=NFL&day=2026-10-01&timeZone=America/New_York",
            TestContext.Current.CancellationToken);
        var onBoard = await http.GetAsync("/api/game-details?id=friday-late&league=NFL", TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.OK, past.StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, otherDay.StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, onBoard.StatusCode);
    }

    [Fact]
    public async Task An_event_just_turned_Final_on_the_board_gets_its_details_as_one_of_today_s()
    {
        await using var server = new ScoreMapServer();
        server.Feed.SetScoreboard(Nfl, LiveGame(server.Clock, "just-now"));
        await using var viewer = await server.ConnectClientAsync();
        await viewer.GameMatchingAsync(game => game.Id == "just-now");
        // The day's list, kept from before it finished, doesn't have it.
        server.Feed.Fail(Nfl);
        using var http = server.CreateClient();

        var response = await http.GetAsync("/api/game-details?id=just-now&league=NFL&day=2026-10-04&timeZone=America/New_York",
            TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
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

        var response = await http.GetAsync("/api/game-details?id=friday-late&league=NFL&day=2026-10-02&timeZone=America/New_York",
            TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.BadGateway, response.StatusCode);
    }

    // Starts at the scenario clock's start, noon Eastern on 4 August 2026, standing still.
    private const string OneFinalOneLive = """
        {
          "games": [
            {
              "id": "finished", "league": "NFL", "status": "final", "startsIn": "-4h",
              "home": { "name": "Kansas City Chiefs", "abbreviation": "KC", "score": 24 },
              "away": { "name": "Buffalo Bills", "abbreviation": "BUF", "score": 17 },
              "venue": { "name": "Test Ground", "city": "Somewhere", "notInVenueList": true }
            },
            {
              "id": "playing", "league": "NFL", "status": "live", "startsIn": "-1h",
              "home": { "name": "Denver Broncos", "abbreviation": "DEN", "score": 7 },
              "away": { "name": "Dallas Cowboys", "abbreviation": "DAL", "score": 3 },
              "venue": { "name": "Test Field", "city": "Elsewhere", "notInVenueList": true }
            }
          ]
        }
        """;

    [Fact]
    public async Task In_a_scenario_today_s_past_events_are_its_Final_events_and_earlier_days_have_none()
    {
        await using var server = new ScoreMapServer { Scenario = "past" };
        server.WriteScenario("past", OneFinalOneLive);

        var today = await PastEventsAsync(server, "day=2026-08-04&timeZone=America/New_York");
        var yesterday = await PastEventsAsync(server, "day=2026-08-03&timeZone=America/New_York");

        Assert.Equal("finished", Assert.Single(today).Id);
        Assert.Empty(yesterday);
    }

    [Fact]
    public async Task A_demo_s_past_events_are_its_own()
    {
        await using var server = new ScoreMapServer();
        server.WriteScenario(DemoBoard.Scenario, OneFinalOneLive);
        server.Feed.SetScoreboard(Nfl, Final("real", new DateTimeOffset(2026, 8, 4, 12, 0, 0, TimeSpan.Zero)));
        await using var demo = await server.ConnectClientAsync(demo: true);
        await demo.NextSnapshotAsync();

        var games = await PastEventsAsync(server, "day=2026-08-04&timeZone=America/New_York&demo=true");

        Assert.Equal("finished", Assert.Single(games).Id);
    }
}
