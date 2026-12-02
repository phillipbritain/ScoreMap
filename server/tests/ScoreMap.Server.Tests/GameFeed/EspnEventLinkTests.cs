using System.Net;
using ScoreMap.Server.GameFeed;
using ScoreMap.Server.Tests.Support;

namespace ScoreMap.Server.Tests.GameFeed;

public class EspnEventLinkTests
{
    private const string Nfl = "football/nfl";
    private const string EventId = "401772938";
    private const string CoreEvent = "https://sports.core.api.espn.com/v2/sports/football/leagues/nfl/events/" + EventId;

    private static EspnGameFeedProvider Feed(StubHttpHandler http) =>
        new(new HttpClient(http) { BaseAddress = new Uri("https://espn.test/sports/") }, TimeProvider.System);

    [Fact]
    public async Task An_event_is_found_on_its_start_day_s_scoreboard()
    {
        var http = StubHttpHandler.Serving(
            (CoreEvent, """{"date":"2025-09-26T00:15Z"}"""),
            ("https://espn.test/sports/football/nfl/scoreboard?dates=20250925",
                """
                {"events":[{"id":"401772938","date":"2025-09-26T00:15Z","status":{"type":{"state":"post"}},
                 "competitions":[{"competitors":[{"homeAway":"home","team":{"abbreviation":"ARI"}},
                 {"homeAway":"away","team":{"abbreviation":"SEA"}}]}]}]}
                """));

        var game = await Feed(http).FindEventAsync(Nfl, EventId, null, TestContext.Current.CancellationToken);

        Assert.NotNull(game);
        Assert.Equal((EventId, ProviderStatus.Final), (game.Id, game.Status));
    }

    [Fact]
    public async Task An_unknown_event_does_not_fetch_any_scoreboards()
    {
        var http = StubHttpHandler.Serving();

        Assert.Null(await Feed(http).FindEventAsync(Nfl, EventId, null, TestContext.Current.CancellationToken));
        Assert.Equal(CoreEvent, Assert.Single(http.Requests).RequestUri!.AbsoluteUri);
    }

    [Fact]
    public async Task An_error_status_is_reported_as_a_feed_error()
    {
        var http = StubHttpHandler.Serving((CoreEvent, StubHttpHandler.ServerError));

        var error = await Assert.ThrowsAsync<HttpRequestException>(() =>
            Feed(http).FindEventAsync(Nfl, EventId, null, TestContext.Current.CancellationToken));

        Assert.Equal(HttpStatusCode.InternalServerError, error.StatusCode);
    }

    [Fact]
    public async Task A_timeout_is_reported_to_the_caller()
    {
        var http = new StubHttpHandler(_ => throw new TaskCanceledException(
            "The configured HttpClient.Timeout elapsed", new TimeoutException()));

        var error = await Assert.ThrowsAsync<TaskCanceledException>(() =>
            Feed(http).FindEventAsync(Nfl, EventId, null, TestContext.Current.CancellationToken));

        Assert.IsType<TimeoutException>(error.InnerException);
    }

    [Fact]
    public async Task Canceling_during_an_event_lookup_cancels_the_request()
    {
        using var leaving = new CancellationTokenSource();
        var http = new StubHttpHandler(_ =>
        {
            leaving.Cancel();
            throw new TaskCanceledException("Canceled", null, leaving.Token);
        });

        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => Feed(http).FindEventAsync(Nfl, EventId, null, leaving.Token));
    }
}
