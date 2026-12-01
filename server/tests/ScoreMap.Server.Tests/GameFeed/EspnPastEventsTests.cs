using Microsoft.Extensions.Time.Testing;
using ScoreMap.Server.GameFeed;
using ScoreMap.Server.Tests.Support;

namespace ScoreMap.Server.Tests.GameFeed;

/// <summary>
/// Past events from ESPN (ADR-0034): a span's Final games, from the scoreboards of the Eastern days it
/// touches, kept once fetched.
/// </summary>
public class EspnPastEventsTests
{
    private const string Nfl = "football/nfl";

    // 2026-10-04 18:00 UTC, 2 PM Eastern.
    private readonly FakeTimeProvider _clock = new(new DateTimeOffset(2026, 10, 4, 18, 0, 0, TimeSpan.Zero));

    private static string Event(string id, string date, string state) => $$$"""
        {"id":"{{{id}}}","date":"{{{date}}}","status":{"type":{"name":"STATUS_X","state":"{{{state}}}"}},
          "competitions":[{"competitors":[
            {"homeAway":"home","team":{"abbreviation":"KC"},"score":"7"},
            {"homeAway":"away","team":{"abbreviation":"BUF"},"score":"3"}]}]}
        """;

    private static string Scoreboard(params string[] events) => $$$"""{"events":[{{{string.Join(',', events)}}}]}""";

    private (EspnGameFeedProvider Provider, StubHttpHandler Http) Espn(params (string Day, string Body)[] days)
    {
        var http = StubHttpHandler.Serving(days.Select(day =>
            ($"https://espn.test/sports/{Nfl}/scoreboard?dates={day.Day}", day.Body)).ToArray());
        return (new EspnGameFeedProvider(new HttpClient(http) { BaseAddress = new Uri("https://espn.test/sports/") }, _clock), http);
    }

    private static string[] DaysAsked(StubHttpHandler http) =>
        http.Requests.Select(request => System.Web.HttpUtility.ParseQueryString(request.RequestUri!.Query)["dates"]!).Order().ToArray();

    [Fact]
    public async Task A_London_day_is_read_from_the_two_Eastern_days_it_touches_keeping_its_Final_games()
    {
        var (espn, http) = Espn(
            ("20261002", Scoreboard(Event("friday-late", "2026-10-03T02:00Z", "post"), Event("friday-early", "2026-10-02T17:00Z", "post"))),
            ("20261003", Scoreboard(Event("saturday", "2026-10-03T19:00Z", "post"), Event("saturday-live", "2026-10-03T21:00Z", "in"),
                Event("saturday-late", "2026-10-04T00:00Z", "post"))));

        // Saturday in London, in summer time.
        var games = await espn.FetchFinalGamesAsync(Nfl, new DateTimeOffset(2026, 10, 2, 23, 0, 0, TimeSpan.Zero),
            new DateTimeOffset(2026, 10, 3, 23, 0, 0, TimeSpan.Zero), CancellationToken.None);

        Assert.Equal(["friday-late", "saturday"], games.Select(game => game.Id).Order());
        Assert.Equal(["20261002", "20261003"], DaysAsked(http));
    }

    [Fact]
    public async Task An_Eastern_day_is_read_from_its_own_scoreboard_alone()
    {
        var (espn, http) = Espn(("20261002", Scoreboard(Event("friday", "2026-10-02T17:00Z", "post"))));

        var games = await espn.FetchFinalGamesAsync(Nfl, new DateTimeOffset(2026, 10, 2, 4, 0, 0, TimeSpan.Zero),
            new DateTimeOffset(2026, 10, 3, 4, 0, 0, TimeSpan.Zero), CancellationToken.None);

        Assert.Equal("friday", Assert.Single(games).Id);
        Assert.Equal(["20261002"], DaysAsked(http));
    }

    [Fact]
    public async Task A_finished_day_is_kept_for_hours_and_today_for_minutes()
    {
        var (espn, http) = Espn(
            ("20261001", Scoreboard(Event("thursday", "2026-10-01T17:00Z", "post"))),
            ("20261004", Scoreboard(Event("sunday", "2026-10-04T15:00Z", "post"))));
        var thursday = (new DateTimeOffset(2026, 10, 1, 4, 0, 0, TimeSpan.Zero), new DateTimeOffset(2026, 10, 2, 4, 0, 0, TimeSpan.Zero));
        var sunday = (new DateTimeOffset(2026, 10, 4, 4, 0, 0, TimeSpan.Zero), new DateTimeOffset(2026, 10, 5, 4, 0, 0, TimeSpan.Zero));
        Task Fetch((DateTimeOffset From, DateTimeOffset To) day) => espn.FetchFinalGamesAsync(Nfl, day.From, day.To, CancellationToken.None);

        await Fetch(thursday);
        await Fetch(sunday);
        _clock.Advance(EspnGameFeedProvider.RecentDayLifetime);
        await Fetch(thursday);
        await Fetch(sunday);

        Assert.Equal(["20261001", "20261004", "20261004"], DaysAsked(http));
    }

    [Fact]
    public async Task A_failed_day_is_not_kept_so_it_is_asked_again()
    {
        var failing = true;
        var http = new StubHttpHandler(_ => failing ? StubHttpHandler.ServerError : Scoreboard(Event("friday", "2026-10-02T17:00Z", "post")));
        var espn = new EspnGameFeedProvider(new HttpClient(http) { BaseAddress = new Uri("https://espn.test/sports/") }, _clock);
        var from = new DateTimeOffset(2026, 10, 2, 4, 0, 0, TimeSpan.Zero);

        await Assert.ThrowsAsync<HttpRequestException>(() => espn.FetchFinalGamesAsync(Nfl, from, from.AddDays(1), CancellationToken.None));
        failing = false;
        var games = await espn.FetchFinalGamesAsync(Nfl, from, from.AddDays(1), CancellationToken.None);

        Assert.Equal("friday", Assert.Single(games).Id);
    }
}
