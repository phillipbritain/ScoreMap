using System.Net;
using System.Net.Http.Json;
using Microsoft.Extensions.DependencyInjection;
using ScoreMap.Server.GameFeed;
using ScoreMap.Server.Games;
using ScoreMap.Server.Live;
using ScoreMap.Server.Tests.Support;
using static ScoreMap.Server.Tests.Support.TestGames;

namespace ScoreMap.Server.Tests.EventLinks;

public class EventLinksTests
{
    [Theory]
    [InlineData(ProviderStatus.Final, GameStatus.Final)]
    [InlineData(ProviderStatus.Postponed, GameStatus.Disrupted)]
    [InlineData(ProviderStatus.Scheduled, GameStatus.Upcoming)]
    public async Task An_event_link_can_find_an_event_outside_the_running_game_board(
        ProviderStatus feedStatus, GameStatus status)
    {
        await using var server = new ScoreMapServer();
        var start = server.Clock.GetUtcNow().AddDays(feedStatus == ProviderStatus.Scheduled ? 3 : -3);
        server.Feed.SetScoreboard(Nfl, Game("401772938", Nfl, start, feedStatus, 7, 3, null, null));
        var board = server.Services.GetRequiredService<RunningGameBoard>();
        using var http = server.CreateClient();

        var linked = await http.GetFromJsonAsync<Game>("/api/event-link?id=nfl-401772938", TestContext.Current.CancellationToken);

        Assert.DoesNotContain(board.Games, game => game.Id == "401772938");
        Assert.NotNull(linked);
        Assert.Equal(("nfl-401772938", status, start), (linked.EventLinkId, linked.Status, linked.StartTime));
    }

    [Fact]
    public async Task An_unknown_event_is_not_found()
    {
        await using var server = new ScoreMapServer();
        using var http = server.CreateClient();

        using var response = await http.GetAsync("/api/event-link?id=nfl-0", TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task A_failed_lookup_is_reported_as_a_feed_failure(bool timeout)
    {
        await using var server = new ScoreMapServer();
        if (timeout) server.Feed.TimeOut(Nfl);
        else server.Feed.Fail(Nfl);
        using var http = server.CreateClient();

        using var response = await http.GetAsync("/api/event-link?id=nfl-401772938", TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.BadGateway, response.StatusCode);
    }

    [Fact]
    public async Task Leaving_during_a_lookup_cancels_the_feed_request()
    {
        await using var server = new ScoreMapServer();
        server.Feed.Hold(Nfl);
        var board = server.Services.GetRequiredService<RunningGameBoard>();
        using var leaving = new CancellationTokenSource();

        var lookup = board.FindLinkedGameAsync("nfl-401772938", leaving.Token);
        await server.Feed.WaitForFetchesAsync(Nfl, 1);
        await leaving.CancelAsync();

        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => lookup);
        await server.Feed.HeldFetchCanceledAsync();
    }
}
