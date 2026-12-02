using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using ScoreMap.Server.GameFeed;
using ScoreMap.Server.Games;
using ScoreMap.Server.Live;
using ScoreMap.Server.Scenarios;
using ScoreMap.Server.Tests.Support;
using static ScoreMap.Server.Tests.Support.TestGames;

namespace ScoreMap.Server.Tests.Live;

/// <summary>
/// Looking up an event's details for its event panel on a running game board: among the board's own events,
/// or a viewer's day's Past events, then by its event link.
/// </summary>
public class DetailsLookupTests
{
    // The server's clock reads 2026-10-04 18:00 UTC; this is 10 PM Friday 2 October, Eastern.
    private static readonly DateTimeOffset FridayLate = new(2026, 10, 3, 2, 0, 0, TimeSpan.Zero);
    private static readonly ViewerDay Friday = ViewerDay.Parse("2026-10-02", "America/New_York")!.Value;
    private static readonly ViewerDay Thursday = ViewerDay.Parse("2026-10-01", "America/New_York")!.Value;

    private static ProviderGame Final(string id) => Game(id, Nfl, FridayLate, ProviderStatus.Final, 24, 17, null, 4);

    private static Task<(DetailsLookup Lookup, GameDetails? Details)> LookUpAsync(
        ScoreMapServer server, string id, ViewerDay? day = null, string? eventLink = null)
    {
        var league = server.Services.GetRequiredService<IOptions<List<League>>>().Value.Single(league => league.Key == Nfl);
        return server.Services.GetRequiredService<RunningGameBoard>()
            .FetchDetailsAsync(league, id, day, eventLink, TestContext.Current.CancellationToken);
    }

    [Fact]
    public async Task Without_a_day_only_the_board_s_own_events_are_looked_up_and_with_one_only_that_day_s_Past_events()
    {
        await using var server = new ScoreMapServer();
        server.Feed.SetScoreboard(Nfl, Final("friday-late"), LiveGame(server.Clock, "playing"));
        await using var viewer = await server.ConnectClientAsync();
        await viewer.GameMatchingAsync(game => game.Id == "playing");

        Assert.Equal(DetailsLookup.Found, (await LookUpAsync(server, "playing")).Lookup);
        Assert.Equal(DetailsLookup.NotOnBoard, (await LookUpAsync(server, "friday-late")).Lookup);
        Assert.Equal(DetailsLookup.Found, (await LookUpAsync(server, "friday-late", Friday)).Lookup);
        Assert.Equal(DetailsLookup.NotOnBoard, (await LookUpAsync(server, "friday-late", Thursday)).Lookup);
    }

    [Fact]
    public async Task An_event_just_turned_Final_on_the_board_is_found_as_one_of_today_s()
    {
        await using var server = new ScoreMapServer();
        server.Feed.SetScoreboard(Nfl, LiveGame(server.Clock, "just-now"));
        await using var viewer = await server.ConnectClientAsync();
        await viewer.GameMatchingAsync(game => game.Id == "just-now");
        // The day's list, kept from before it finished, doesn't have it.
        server.Feed.Fail(Nfl);

        var (lookup, _) = await LookUpAsync(server, "just-now", ViewerDay.Parse("2026-10-04", "America/New_York"));

        Assert.Equal(DetailsLookup.Found, lookup);
    }

    [Fact]
    public async Task An_event_not_found_is_looked_up_by_its_event_link_under_the_same_day()
    {
        await using var server = new ScoreMapServer();
        server.Feed.SetScoreboard(Nfl, Final("friday-late"));

        Assert.Equal(DetailsLookup.Found, (await LookUpAsync(server, "friday-late", eventLink: "nfl-friday-late")).Lookup);
        Assert.Equal(DetailsLookup.NotOnBoard,
            (await LookUpAsync(server, "friday-late", Thursday, eventLink: "nfl-friday-late")).Lookup);
        // A link must be to the event asked about.
        Assert.Equal(DetailsLookup.NotOnBoard, (await LookUpAsync(server, "other", eventLink: "nfl-friday-late")).Lookup);
    }

    [Fact]
    public async Task An_event_whose_Past_events_lookup_failed_is_looked_up_by_its_event_link()
    {
        await using var server = new ScoreMapServer();
        server.Feed.SetScoreboard(Nfl, Final("friday-late"));
        server.Feed.FailFinalGames(Nfl);

        Assert.Equal(DetailsLookup.FeedFailed, (await LookUpAsync(server, "friday-late", Friday)).Lookup);
        Assert.Equal(DetailsLookup.Found, (await LookUpAsync(server, "friday-late", Friday, "nfl-friday-late")).Lookup);
    }

    [Fact]
    public async Task An_event_not_on_the_board_is_told_apart_from_a_feed_failing()
    {
        await using var server = new ScoreMapServer();
        server.Feed.SetScoreboard(Nfl, LiveGame(server.Clock, "playing"));
        server.Feed.SetDetails("playing", null);
        await using var viewer = await server.ConnectClientAsync();
        await viewer.GameMatchingAsync(game => game.Id == "playing");

        Assert.Equal((DetailsLookup.NotOnBoard, null), await LookUpAsync(server, "unknown"));
        Assert.Equal((DetailsLookup.NotOnBoard, null), await LookUpAsync(server, "unknown", eventLink: "nfl-unknown"));
        Assert.Equal((DetailsLookup.FeedFailed, null), await LookUpAsync(server, "playing"));
        server.Feed.Fail(Nfl);
        Assert.Equal((DetailsLookup.FeedFailed, null), await LookUpAsync(server, "unknown", eventLink: "nfl-unknown"));
    }

    [Theory]
    [InlineData(ProviderStatus.Postponed)]
    [InlineData(ProviderStatus.Canceled)]
    [InlineData(ProviderStatus.Suspended)]
    public async Task A_Disrupted_event_s_details_are_not_looked_up_by_its_event_link(ProviderStatus status)
    {
        await using var server = new ScoreMapServer();
        server.Feed.SetScoreboard(Nfl, Game("off", Nfl, FridayLate, status, null, null, null, null));

        Assert.Equal((DetailsLookup.NotOnBoard, null), await LookUpAsync(server, "off", eventLink: "nfl-off"));
    }

    [Fact]
    public async Task Only_the_board_of_real_events_says_it_is_one()
    {
        await using var server = new ScoreMapServer();
        server.WriteScenario(DemoBoard.Scenario, """{ "games": [] }""");
        await using var demo = await server.ConnectClientAsync(demo: true);
        await demo.NextSnapshotAsync();
        await using var scenario = new ScoreMapServer { Scenario = "made-up" };
        scenario.WriteScenario("made-up", """{ "games": [] }""");

        Assert.True(server.Services.GetRequiredService<RunningGameBoard>().IsRealGameBoard);
        Assert.False(server.Services.GetRequiredService<DemoBoard>().Running?.IsRealGameBoard);
        Assert.False(scenario.Services.GetRequiredService<RunningGameBoard>().IsRealGameBoard);
    }
}
