using Microsoft.Extensions.Time.Testing;
using ScoreMap.Server.GameFeed;
using ScoreMap.Server.Games;
using ScoreMap.Server.Tests.Support;

namespace ScoreMap.Server.Tests.GameFeed;

/// <summary>Runs saved real ESPN scoreboard responses through the adapter.</summary>
public class EspnGameFeedProviderTests
{
    private const string Nfl = "football/nfl";

    private static async Task<IReadOnlyList<ProviderGame>> FetchFixtureAsync(string fixture, string leagueKey)
    {
        var body = await File.ReadAllTextAsync(Path.Combine(AppContext.BaseDirectory, "Fixtures", "Espn", fixture));
        var provider = new EspnGameFeedProvider(
            new HttpClient(StubHttpHandler.Returning(body)) { BaseAddress = new Uri("https://espn.test/sports/") },
            new FakeTimeProvider(new DateTimeOffset(2026, 10, 4, 18, 0, 0, TimeSpan.Zero)));
        return await provider.FetchScoreboardAsync(leagueKey, CancellationToken.None);
    }

    [Fact]
    public async Task College_hockey_scoreboard_keeps_a_tied_overtime_final_and_its_venue()
    {
        var game = Assert.Single(await FetchFixtureAsync("college-hockey.json", "hockey/mens-college-hockey"));

        Assert.Equal(ProviderStatus.Final, game.Status);
        Assert.Equal(4, game.Period);
        Assert.Equal(("MRMK", 5), (game.Sides().Home.Abbreviation, game.Sides().Home.Score));
        Assert.Equal(("CONN", 5), (game.Sides().Away.Abbreviation, game.Sides().Away.Score));
        Assert.Equal(new ProviderVenue("Lawler Arena", "North Andover", "MA", "USA", "1218"), game.Venue);
    }

    [Fact]
    public async Task Final_game_abroad_carries_its_real_venue_teams_and_scores()
    {
        var games = await FetchFixtureAsync("nfl.json", Nfl);

        var london = Assert.Single(games, g => g.Id == "401872965");
        Assert.Equal(Nfl, london.LeagueKey);
        Assert.Equal(new DateTimeOffset(2026, 10, 4, 13, 30, 0, TimeSpan.Zero), london.StartTime);
        Assert.Equal(new ProviderTeam("WSH", "Washington Commanders",
            "https://a.espncdn.com/i/teamlogos/nfl/500/scoreboard/wsh.png", 13, Location: "Washington", Nickname: "Commanders"), london.Sides().Home);
        Assert.Equal(new ProviderTeam("IND", "Indianapolis Colts",
            "https://a.espncdn.com/i/teamlogos/nfl/500/scoreboard/ind.png", 30, Location: "Indianapolis", Nickname: "Colts"), london.Sides().Away);
        Assert.Equal(ProviderStatus.Final, london.Status);
        Assert.Equal("0:00", london.DisplayClock);
        Assert.Equal(4, london.Period);
        Assert.Equal(new ProviderVenue("Tottenham Hotspur Stadium", "London", null, "England", "5534"), london.Venue);
    }

    [Fact]
    public async Task A_team_shows_its_logo_for_dark_backgrounds_where_ESPN_gives_one()
    {
        var body = Fixture("nfl.json").Replace(
            "\"logo\": \"https://a.espncdn.com/i/teamlogos/nfl/500/scoreboard/wsh.png\"",
            "\"logo\": \"https://a.espncdn.com/i/teamlogos/nfl/500/scoreboard/wsh.png\", \"logoDark\": \"https://a.espncdn.com/i/teamlogos/nfl/500-dark/scoreboard/wsh.png\"");
        var (provider, _) = ProviderAnswering(body, "{}");

        var london = Assert.Single(await provider.FetchScoreboardAsync(Nfl, CancellationToken.None), g => g.Id == "401872965");

        Assert.Equal("https://a.espncdn.com/i/teamlogos/nfl/500-dark/scoreboard/wsh.png", london.Sides().Home.LogoUrl);
        Assert.Equal("https://a.espncdn.com/i/teamlogos/nfl/500/scoreboard/ind.png", london.Sides().Away.LogoUrl);
    }

    [Fact]
    public async Task Game_in_progress_carries_score_clock_and_period()
    {
        var games = await FetchFixtureAsync("nfl.json", Nfl);

        var game = Assert.Single(games, g => g.Id == "401872978");
        Assert.Equal(ProviderStatus.InProgress, game.Status);
        Assert.Equal(22, game.Sides().Home.Score);
        Assert.Equal(19, game.Sides().Away.Score);
        Assert.Equal("4:28", game.DisplayClock);
        Assert.Equal(3, game.Period);
        Assert.Equal(new ProviderVenue("Bank of America Stadium", "Charlotte", "NC", "USA", "3628"), game.Venue);
    }

    [Fact]
    public async Task Scheduled_game_has_no_score_clock_or_period_yet()
    {
        var games = await FetchFixtureAsync("nfl.json", Nfl);

        var game = Assert.Single(games, g => g.Id == "401872979");
        Assert.Equal(ProviderStatus.Scheduled, game.Status);
        Assert.Equal(new DateTimeOffset(2026, 10, 6, 0, 15, 0, TimeSpan.Zero), game.StartTime);
        Assert.Null(game.Sides().Home.Score);
        Assert.Null(game.Sides().Away.Score);
        Assert.Null(game.DisplayClock);
        Assert.Null(game.Period);
    }

    [Fact]
    public async Task Every_game_on_the_scoreboard_is_reported()
    {
        var games = await FetchFixtureAsync("nfl.json", Nfl);

        Assert.Equal(["401872978", "401872965", "401872971", "401872979"], games.Select(g => g.Id));
    }

    [Fact]
    public async Task Baseball_game_in_progress_carries_its_inning_and_which_half_is_being_played()
    {
        var games = await FetchFixtureAsync("mlb.json", "baseball/mlb");

        var game = Assert.Single(games, g => g.Id == "401908014");
        Assert.Equal(ProviderStatus.InProgress, game.Status);
        Assert.Equal(7, game.Period);
        Assert.Equal(ProviderPeriodPhase.InningTop, game.Phase);
        Assert.Equal(1, game.Sides().Home.Score);
        Assert.Equal(2, game.Sides().Away.Score);
        Assert.Equal(new ProviderVenue("Dodger Stadium", "Los Angeles", "California", null, "19"), game.Venue);
    }

    [Fact]
    public async Task College_softball_games_are_between_two_sides_at_their_venue()
    {
        var games = await FetchFixtureAsync("college-softball.json", "baseball/college-softball");

        Assert.Equal(["401873589", "401873588"], games.Select(g => g.Id));
        var game = Assert.Single(games, g => g.Id == "401873588");
        Assert.Equal(ProviderStatus.Final, game.Status);
        Assert.Equal(9, game.Period);
        Assert.Equal(("TENN", 2), (game.Sides().Home.Abbreviation, game.Sides().Home.Score));
        Assert.Equal(("TTU", 1), (game.Sides().Away.Abbreviation, game.Sides().Away.Score));
        Assert.Equal(new ProviderVenue("OGE Energy Field at Devon Park", "Oklahoma City", "Oklahoma", null, "5006"), game.Venue);
    }

    [Fact]
    public async Task Cricket_chase_in_progress_carries_runs_wickets_overs_and_target()
    {
        var games = await FetchFixtureAsync("cricket-live.json", "cricket/8656");

        var game = Assert.Single(games, g => g.Id == "1551869");
        Assert.Equal((ProviderStatus.InProgress, 2), (game.Status, game.Period));
        // "100/6 (13/20 ov, target 187)" chasing "186/6".
        Assert.Equal((100, new ProviderInnings(6, "13", 20, 187)), (game.Sides().Home.Score, game.Sides().Home.Innings));
        Assert.Equal((186, new ProviderInnings(6)), (game.Sides().Away.Score, game.Sides().Away.Innings));
        Assert.Equal(new ProviderVenue("Mangaung Oval, Bloemfontein", "Bloemfontein", "", "South Africa", "59042"), game.Venue);
    }

    [Fact]
    public async Task Live_cricket_game_has_its_batting_side_in_possession()
    {
        var games = await FetchFixtureAsync("cricket-live.json", "cricket/8656");

        // Knights (home) are chasing in the second innings.
        var game = Assert.Single(games, g => g.Id == "1551869");
        Assert.Equal(new ProviderSituation(null, Possession: "KNGHT"), game.Situation);
    }

    [Fact]
    public async Task Cricket_innings_break_has_no_batting_side()
    {
        var body = Fixture("cricket-live.json").Replace("\"description\":\"Live\"", "\"description\":\"Innings break\"");
        var provider = ProviderOver(StubHttpHandler.Returning(body));

        var games = await provider.FetchScoreboardAsync("cricket/8656", CancellationToken.None);

        var game = Assert.Single(games, g => g.Id == "1551869");
        Assert.Equal(ProviderPeriodPhase.Break, game.Phase);
        Assert.Null(game.Situation);
    }

    [Fact]
    public async Task Cricket_side_all_out_has_its_runs_without_wickets()
    {
        var games = await FetchFixtureAsync("cricket-ipl-2026.json", "cricket/8048");

        var game = Assert.Single(games, g => g.Id == "1527676");
        Assert.Equal(ProviderStatus.Final, game.Status);
        // "127" all out, chased down with "128/2 (12.1/20 ov, target 128)".
        Assert.Equal((127, new ProviderInnings(null)), (game.Sides().Away.Score, game.Sides().Away.Innings));
        Assert.Equal((128, new ProviderInnings(2, "12.1", 20, 128)), (game.Sides().Home.Score, game.Sides().Home.Innings));
    }

    [Fact]
    public async Task Cricket_side_that_never_batted_has_no_score()
    {
        var games = await FetchFixtureAsync("cricket-ipl-2026.json", "cricket/8048");

        // No result: the home side batted first, and rain stopped play before the away side batted.
        var game = Assert.Single(games, g => g.Id == "1527685");
        Assert.Equal((25, new ProviderInnings(2, "3.4", 20)), (game.Sides().Home.Score, game.Sides().Home.Innings));
        Assert.Equal((null, null), (game.Sides().Away.Score, game.Sides().Away.Innings));
    }

    [Fact]
    public async Task College_football_final_is_reported()
    {
        var games = await FetchFixtureAsync("college-football.json", "football/college-football");

        var game = Assert.Single(games);
        Assert.Equal(ProviderStatus.Final, game.Status);
        Assert.Equal(("UGA", 38), (game.Sides().Home.Abbreviation, game.Sides().Home.Score));
        Assert.Equal(("VAN", 14), (game.Sides().Away.Abbreviation, game.Sides().Away.Score));
        Assert.Equal(4, game.Period);
    }

    [Fact]
    public async Task Basketball_final_carries_quarter_and_score()
    {
        var games = await FetchFixtureAsync("nba.json", "basketball/nba");

        var game = Assert.Single(games);
        Assert.Equal(ProviderStatus.Final, game.Status);
        Assert.Equal(("DEN", 97), (game.Sides().Home.Abbreviation, game.Sides().Home.Score));
        Assert.Equal(("UTAH", 109), (game.Sides().Away.Abbreviation, game.Sides().Away.Score));
        Assert.Equal(4, game.Period);
    }

    [Fact]
    public async Task College_basketball_game_abroad_is_scheduled_at_its_real_venue()
    {
        var games = await FetchFixtureAsync("mens-college-basketball.json", "basketball/mens-college-basketball?groups=50");

        var game = Assert.Single(games);
        Assert.Equal("basketball/mens-college-basketball?groups=50", game.LeagueKey);
        Assert.Equal(ProviderStatus.Scheduled, game.Status);
        Assert.Equal(new ProviderVenue("Palazzo dello Sport", "Rome", "Italy", null, "3282"), game.Venue);
    }

    /// <summary>
    /// ESPN gives no logo for most college basketball opponents from outside Division I (here an NAIA
    /// school): not on the scoreboard, nor on the team's own page, nor on its image server. The team
    /// comes through without one, for the app to show its mark in its place.
    /// </summary>
    [Fact]
    public async Task College_basketball_team_ESPN_gives_no_logo_comes_through_without_one()
    {
        var game = Assert.Single(await FetchFixtureAsync("college-basketball-team-without-logo.json", "basketball/mens-college-basketball?groups=50"));

        Assert.Equal(("LCHR", "Louisiana Christian Wildcats", null), (game.Sides().Away.Abbreviation, game.Sides().Away.FullName, game.Sides().Away.LogoUrl));
        Assert.Equal("https://a.espncdn.com/i/teamlogos/ncaa/500-dark/2582.png", game.Sides().Home.LogoUrl);
    }

    [Fact]
    public async Task Hockey_game_in_progress_carries_score_clock_and_period()
    {
        var games = await FetchFixtureAsync("nhl.json", "hockey/nhl");

        var game = Assert.Single(games, g => g.Id == "401891778");
        Assert.Equal(ProviderStatus.InProgress, game.Status);
        Assert.Equal(("ANA", 2), (game.Sides().Home.Abbreviation, game.Sides().Home.Score));
        Assert.Equal(("FLA", 1), (game.Sides().Away.Abbreviation, game.Sides().Away.Score));
        Assert.Equal("6:35", game.DisplayClock);
        Assert.Equal(3, game.Period);
        Assert.Equal(ProviderPeriodPhase.Playing, game.Phase);
    }

    [Fact]
    public async Task Soccer_full_time_is_final_after_two_halves()
    {
        var games = await FetchFixtureAsync("soccer-eng1-fulltime.json", "soccer/eng.1");

        var game = Assert.Single(games);
        Assert.Equal(ProviderStatus.Final, game.Status);
        Assert.Equal(("NFO", 1), (game.Sides().Home.Abbreviation, game.Sides().Home.Score));
        Assert.Equal(("MNC", 0), (game.Sides().Away.Abbreviation, game.Sides().Away.Score));
        Assert.Equal(2, game.Period);
        Assert.Equal(new ProviderVenue("The City Ground", "Nottingham", null, "England", "131"), game.Venue);
    }

    [Fact]
    public async Task Soccer_final_after_extra_time_reaches_the_fourth_period()
    {
        var games = await FetchFixtureAsync("soccer-worldcup-final-aet.json", "soccer/fifa.world");

        var game = Assert.Single(games);
        Assert.Equal(ProviderStatus.Final, game.Status);
        Assert.Equal(("ESP", 1), (game.Sides().Home.Abbreviation, game.Sides().Home.Score));
        Assert.Equal(("ARG", 0), (game.Sides().Away.Abbreviation, game.Sides().Away.Score));
        Assert.Equal(4, game.Period);
    }

    [Fact]
    public async Task Scheduled_soccer_game_has_no_score_clock_or_period_yet()
    {
        var games = await FetchFixtureAsync("soccer-mls-scheduled.json", "soccer/usa.1");

        var game = Assert.Single(games);
        Assert.Equal(ProviderStatus.Scheduled, game.Status);
        Assert.Null(game.Sides().Home.Score);
        Assert.Null(game.DisplayClock);
        Assert.Null(game.Period);
        Assert.Equal(new ProviderVenue("Soldier Field", "Chicago, Illinois", null, "USA", "1452"), game.Venue);
    }

    [Theory]
    [InlineData("STATUS_HALFTIME", "Halftime", ProviderPeriodPhase.Break)]
    [InlineData("STATUS_END_PERIOD", "End of 2nd", ProviderPeriodPhase.Break)]
    [InlineData("STATUS_END_OF_EXTRATIME", "End ET", ProviderPeriodPhase.Break)]
    [InlineData("STATUS_SHOOTOUT", "Shootout", ProviderPeriodPhase.Shootout)]
    [InlineData("STATUS_IN_PROGRESS", "4:28 - 3rd", ProviderPeriodPhase.Playing)]
    public async Task Breaks_and_shootouts_are_reported_as_the_phase_of_the_period(
        string statusName, string shortDetail, ProviderPeriodPhase phase)
    {
        var body = $$$"""
            {"events":[{"id":"1","date":"2026-10-04T17:00Z",
              "status":{"displayClock":"0:00","period":2,
                "type":{"name":"{{{statusName}}}","state":"in","completed":false,"shortDetail":"{{{shortDetail}}}"}},
              "competitions":[{"competitors":[
                {"homeAway":"home","team":{"abbreviation":"H","displayName":"Home"},"score":"1"},
                {"homeAway":"away","team":{"abbreviation":"A","displayName":"Away"},"score":"0"}]}]}]}
            """;
        var provider = new EspnGameFeedProvider(
            new HttpClient(StubHttpHandler.Returning(body)) { BaseAddress = new Uri("https://espn.test/sports/") },
            new FakeTimeProvider(new DateTimeOffset(2026, 10, 4, 18, 0, 0, TimeSpan.Zero)));

        var game = Assert.Single(await provider.FetchScoreboardAsync("hockey/nhl", CancellationToken.None));

        Assert.Equal(ProviderStatus.InProgress, game.Status);
        Assert.Equal(phase, game.Phase);
    }

    private static async Task<IReadOnlyList<string>> RequestedUrlsAtAsync(DateTimeOffset now)
    {
        var handler = StubHttpHandler.Returning("""{"events":[]}""");
        var provider = new EspnGameFeedProvider(
            new HttpClient(handler) { BaseAddress = new Uri("https://espn.test/sports/") },
            new FakeTimeProvider(now));

        await provider.FetchScoreboardAsync(Nfl, CancellationToken.None);

        return handler.Requests.Select(r => r.RequestUri!.ToString()).Order().ToList();
    }

    [Fact]
    public async Task Asks_for_the_league_scoreboards_of_yesterday_and_today_in_US_Eastern_days()
    {
        // 18:00 UTC on 4 Oct is 14:00 in New York; yesterday's games may still be Live, Final or Disrupted.
        var urls = await RequestedUrlsAtAsync(new DateTimeOffset(2026, 10, 4, 18, 0, 0, TimeSpan.Zero));

        Assert.Equal([
            "https://espn.test/sports/football/nfl/scoreboard?dates=20261003&limit=500",
            "https://espn.test/sports/football/nfl/scoreboard?dates=20261004&limit=500",
        ], urls);
    }

    [Fact]
    public async Task Within_upcoming_window_of_US_Eastern_midnight_also_asks_for_tomorrows_scoreboard()
    {
        // 22:30 UTC on 4 Oct is 18:30 EDT (5.5 h before midnight, inside the 6 h Upcoming window, ADR-0029).
        var urls = await RequestedUrlsAtAsync(new DateTimeOffset(2026, 10, 4, 22, 30, 0, TimeSpan.Zero));

        Assert.Equal([
            "https://espn.test/sports/football/nfl/scoreboard?dates=20261003&limit=500",
            "https://espn.test/sports/football/nfl/scoreboard?dates=20261004&limit=500",
            "https://espn.test/sports/football/nfl/scoreboard?dates=20261005&limit=500",
        ], urls);

        // 21:30 UTC on 4 Oct is 17:30 EDT (6.5 h before midnight, outside the 6 h Upcoming window).
        var earlier = await RequestedUrlsAtAsync(new DateTimeOffset(2026, 10, 4, 21, 30, 0, TimeSpan.Zero));
        Assert.DoesNotContain("https://espn.test/sports/football/nfl/scoreboard?dates=20261005&limit=500", earlier);
    }

    [Fact]
    public async Task A_game_listed_on_more_than_one_day_is_reported_once()
    {
        var body = await File.ReadAllTextAsync(Path.Combine(AppContext.BaseDirectory, "Fixtures", "Espn", "nfl.json"), TestContext.Current.CancellationToken);
        var provider = new EspnGameFeedProvider(
            new HttpClient(StubHttpHandler.Returning(body)) { BaseAddress = new Uri("https://espn.test/sports/") },
            new FakeTimeProvider(new DateTimeOffset(2026, 10, 5, 2, 0, 0, TimeSpan.Zero)));

        var games = await provider.FetchScoreboardAsync(Nfl, CancellationToken.None);

        Assert.Equal(["401872978", "401872965", "401872971", "401872979"], games.Select(g => g.Id));
    }

    [Fact]
    public async Task Each_days_scoreboard_contributes_its_games()
    {
        static string OneGame(string id) => """
            {"events":[{"id":"ID","date":"2026-10-04T17:00Z","competitions":[{"venue":{"fullName":"V"},
              "competitors":[{"homeAway":"home","team":{"abbreviation":"H"}},{"homeAway":"away","team":{"abbreviation":"A"}}],
              "status":{"type":{"name":"STATUS_FINAL","state":"post"}}}]}]}
            """.Replace("\"ID\"", $"\"{id}\"");
        var handler = new StubHttpHandler(r => OneGame(r.RequestUri!.Query.Contains("20261003") ? "yesterday" : "today"));
        var provider = new EspnGameFeedProvider(
            new HttpClient(handler) { BaseAddress = new Uri("https://espn.test/sports/") },
            new FakeTimeProvider(new DateTimeOffset(2026, 10, 4, 18, 0, 0, TimeSpan.Zero)));

        var games = await provider.FetchScoreboardAsync(Nfl, CancellationToken.None);

        Assert.Equal(["today", "yesterday"], games.Select(g => g.Id).Order());
    }

    [Fact]
    public async Task League_key_can_carry_extra_scoreboard_options()
    {
        // College basketball only lists every Division I game when asked for group 50.
        var handler = StubHttpHandler.Returning("""{"events":[]}""");
        var provider = new EspnGameFeedProvider(
            new HttpClient(handler) { BaseAddress = new Uri("https://espn.test/sports/") },
            new FakeTimeProvider(new DateTimeOffset(2026, 10, 4, 18, 0, 0, TimeSpan.Zero)));

        await provider.FetchScoreboardAsync("basketball/mens-college-basketball?groups=50", CancellationToken.None);

        Assert.Contains(handler.Requests, r => r.RequestUri!.ToString()
            == "https://espn.test/sports/basketball/mens-college-basketball/scoreboard?groups=50&dates=20261004&limit=500");
    }

    private const string NoVenueScoreboard = """
        {"events":[{"id":"1","date":"2026-10-04T17:00Z","competitions":[{
          "competitors":[
            {"homeAway":"home","team":{"id":"29","abbreviation":"CAR","displayName":"Carolina Panthers"}},
            {"homeAway":"away","team":{"id":"22","abbreviation":"ARI","displayName":"Arizona Cardinals"}}],
          "status":{"type":{"name":"STATUS_SCHEDULED","state":"pre"}}}]}]}
        """;

    private static (EspnGameFeedProvider Provider, StubHttpHandler Handler) ProviderAnswering(string scoreboard, string team)
    {
        var handler = new StubHttpHandler(request =>
            request.RequestUri!.AbsolutePath.Contains("/scoreboard") ? scoreboard : team);
        var provider = new EspnGameFeedProvider(
            new HttpClient(handler) { BaseAddress = new Uri("https://espn.test/sports/") },
            new FakeTimeProvider(new DateTimeOffset(2026, 10, 4, 18, 0, 0, TimeSpan.Zero)));
        return (provider, handler);
    }

    [Fact]
    public async Task Game_with_no_venue_carries_the_home_teams_city_from_its_franchise_venue()
    {
        var (provider, handler) = ProviderAnswering(NoVenueScoreboard, """
            {"team":{"id":"29","location":"Carolina","franchise":{"venue":{"fullName":"Bank of America Stadium",
              "address":{"city":"Charlotte","state":"NC","zipCode":"28202","country":"USA"}}}}}
            """);

        var game = Assert.Single(await provider.FetchScoreboardAsync(Nfl, CancellationToken.None));

        Assert.Null(game.Venue);
        Assert.Equal(new ProviderCity("Charlotte", "NC", "USA"), game.Sides().Home.HomeCity);
        Assert.Contains(handler.Requests, r => r.RequestUri!.ToString() == "https://espn.test/sports/football/nfl/teams/29");
    }

    [Fact]
    public async Task Home_team_without_a_franchise_venue_falls_back_to_its_location_name()
    {
        // College and soccer teams have no franchise venue; "location" is the best ESPN offers.
        var (provider, _) = ProviderAnswering(NoVenueScoreboard, """{"team":{"id":"150","location":"Duke"}}""");

        var game = Assert.Single(await provider.FetchScoreboardAsync(Nfl, CancellationToken.None));

        Assert.Equal(new ProviderCity("Duke", null, null), game.Sides().Home.HomeCity);
    }

    [Fact]
    public async Task Each_home_team_is_looked_up_only_once()
    {
        var (provider, handler) = ProviderAnswering(NoVenueScoreboard, """{"team":{"id":"29","location":"Carolina"}}""");

        await provider.FetchScoreboardAsync(Nfl, CancellationToken.None);
        await provider.FetchScoreboardAsync(Nfl, CancellationToken.None);

        Assert.Single(handler.Requests, r => r.RequestUri!.AbsolutePath.Contains("/teams/"));
    }

    [Fact]
    public async Task Home_teams_are_not_looked_up_for_games_with_a_venue()
    {
        var body = await File.ReadAllTextAsync(Path.Combine(AppContext.BaseDirectory, "Fixtures", "Espn", "nfl.json"), TestContext.Current.CancellationToken);
        var (provider, handler) = ProviderAnswering(body, "{}");

        var games = await provider.FetchScoreboardAsync(Nfl, CancellationToken.None);

        Assert.DoesNotContain(handler.Requests, r => r.RequestUri!.AbsolutePath.Contains("/teams/"));
        Assert.All(games, g => Assert.Null(g.Sides().Home.HomeCity));
    }

    [Fact]
    public async Task A_failed_team_lookup_still_reports_the_game()
    {
        var handler = new StubHttpHandler(request => request.RequestUri!.AbsolutePath.Contains("/scoreboard")
            ? NoVenueScoreboard
            : throw new HttpRequestException("ESPN is down"));
        var provider = new EspnGameFeedProvider(
            new HttpClient(handler) { BaseAddress = new Uri("https://espn.test/sports/") },
            new FakeTimeProvider(new DateTimeOffset(2026, 10, 4, 18, 0, 0, TimeSpan.Zero)));

        var game = Assert.Single(await provider.FetchScoreboardAsync(Nfl, CancellationToken.None));

        Assert.Null(game.Sides().Home.HomeCity);
    }

    private static string Fixture(string name) =>
        File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "Fixtures", "Espn", name));

    private static EspnGameFeedProvider ProviderOver(StubHttpHandler handler) => new(
        new HttpClient(handler) { BaseAddress = new Uri("https://espn.test/sports/") },
        new FakeTimeProvider(new DateTimeOffset(2026, 10, 4, 18, 0, 0, TimeSpan.Zero)));

    [Fact]
    public async Task Teams_carry_their_poll_ranking_and_record()
    {
        var games = await FetchFixtureAsync("college-football-ranked.json", "football/college-football");

        var game = Assert.Single(games, g => g.Id == "401752865");
        Assert.Equal(("ILL", 17, "5-2"), (game.Sides().Home.Abbreviation, game.Sides().Home.Rank, game.Sides().Home.Record));
        Assert.Equal(("OSU", 1, "6-0"), (game.Sides().Away.Abbreviation, game.Sides().Away.Rank, game.Sides().Away.Record));
    }

    [Fact]
    public async Task College_teams_carry_their_conference_id()
    {
        // Villanova (Big East, 4) at Notre Dame (ACC, 2): ESPN's ids are its basketball ones.
        var games = await FetchFixtureAsync("mens-college-basketball.json", "basketball/mens-college-basketball?groups=50");

        var game = Assert.Single(games);
        Assert.Equal(("4", "2"), (game.Sides().Home.ConferenceId, game.Sides().Away.ConferenceId));
    }

    [Fact]
    public async Task Teams_in_a_feed_without_conferences_have_none()
    {
        var games = await FetchFixtureAsync("college-hockey.json", "hockey/mens-college-hockey");

        Assert.All(games, game => Assert.Equal((null, null), (game.Sides().Home.ConferenceId, game.Sides().Away.ConferenceId)));
    }

    [Fact]
    public async Task Unranked_teams_have_no_rank()
    {
        // ESPN ranks every team outside its poll 99.
        var games = await FetchFixtureAsync("college-football-ranked.json", "football/college-football");

        var game = Assert.Single(games, g => g.Id == "401761625");
        Assert.Equal((null, null), (game.Sides().Home.Rank, game.Sides().Away.Rank));
    }

    [Fact]
    public async Task Soccer_record_is_wins_draws_and_losses()
    {
        var games = await FetchFixtureAsync("soccer-eng1-goals-and-cards.json", "soccer/eng.1");

        var game = Assert.Single(games, g => g.Id == "740656");
        Assert.Equal(("ARS", "5-1-1"), (game.Sides().Home.Abbreviation, game.Sides().Home.Record));
        Assert.Equal(("WHU", "1-1-5"), (game.Sides().Away.Abbreviation, game.Sides().Away.Record));
    }

    [Fact]
    public async Task Game_carries_its_note()
    {
        var games = await FetchFixtureAsync("mlb.json", "baseball/mlb");

        Assert.Equal("NLDS - Game 2", Assert.Single(games, g => g.Id == "401908014").Note);
    }

    [Theory]
    [InlineData("nfl-scheduled-odds.json", Nfl, "https://www.espn.com/nfl/game/_/gameId/401872995/seahawks-broncos")]
    [InlineData("mlb-live.json", "baseball/mlb", "https://www.espn.com/mlb/game/_/gameId/401908032")]
    [InlineData("nba-live.json", "basketball/nba", "https://www.espn.com/nba/game?gameId=401898405")]
    [InlineData("cricket-live.json", "cricket/8656", "https://www.espn.in/cricket/series/8656/game/1551869/knights-vs-easterns-pool-a-csa-pro20-cup-2026-27")]
    public async Task Game_carries_its_ESPN_game_page(string fixture, string leagueKey, string page)
    {
        var games = await FetchFixtureAsync(fixture, leagueKey);

        Assert.Equal(page, games[0].EspnUrl);
    }

    [Theory]
    [InlineData("mlb-live.json", "baseball/mlb", "FS1")]
    [InlineData("nfl-scheduled-odds.json", Nfl, "Prime Video")]
    public async Task Game_carries_its_TV_networks(string fixture, string leagueKey, string tv)
    {
        var games = await FetchFixtureAsync(fixture, leagueKey);

        Assert.Equal(tv, games[0].Tv);
    }

    [Fact]
    public async Task Game_with_no_broadcasts_listed_has_no_TV_network()
    {
        var games = await FetchFixtureAsync("nba-live.json", "basketball/nba");

        Assert.Null(games[0].Tv);
    }

    [Fact]
    public async Task Game_with_no_ESPN_page_listed_has_none()
    {
        var games = await FetchFixtureAsync("nfl.json", Nfl);

        Assert.All(games, g => Assert.Null(g.EspnUrl));
    }

    [Fact]
    public async Task Game_without_notes_has_no_note()
    {
        var games = await FetchFixtureAsync("soccer-eng1-goals-and-cards.json", "soccer/eng.1");

        Assert.All(games, g => Assert.Null(g.Note));
    }

    [Fact]
    public async Task Live_basketball_game_carries_its_last_play()
    {
        var game = Assert.Single(await FetchFixtureAsync("nba-live.json", "basketball/nba"));

        Assert.Equal(new ProviderSituation("Mitchell Robinson defensive rebound"), game.Situation);
    }

    [Fact]
    public async Task Live_hockey_game_carries_its_last_play()
    {
        var game = Assert.Single(await FetchFixtureAsync("nhl-live.json", "hockey/nhl"));

        Assert.Equal(new ProviderSituation("Start of 1st Period"), game.Situation);
    }

    private const string ChourioPostseason =
        "https://sports.core.api.espn.com/v2/sports/baseball/leagues/mlb/seasons/2026/types/3/athletes/4917869/statistics";

    /// <summary>The live MLB scoreboard, a live summary, and the core endpoint's statistics for its batter (or a failure).</summary>
    private static async Task<(ProviderGame Game, EspnGameFeedProvider Provider, StubHttpHandler Handler)> LiveBaseballAsync(string statistics)
    {
        var body = await File.ReadAllTextAsync(Path.Combine(AppContext.BaseDirectory, "Fixtures", "Espn", "mlb-live.json"));
        var summary = """{"header":{"competitions":[{"status":{"type":{"state":"in"}}}]},"boxscore":{"players":[]}}""";
        var handler = StubHttpHandler.Serving(
            ("https://espn.test/sports/baseball/mlb/summary", summary),
            ("https://espn.test/sports/", body),
            (ChourioPostseason, statistics));
        var provider = new EspnGameFeedProvider(new HttpClient(handler) { BaseAddress = new Uri("https://espn.test/sports/") },
            new FakeTimeProvider(new DateTimeOffset(2026, 10, 4, 18, 0, 0, TimeSpan.Zero)));
        return (Assert.Single(await provider.FetchScoreboardAsync("baseball/mlb", CancellationToken.None)), provider, handler);
    }

    private const string ChourioStatistics = """
        {"splits": {"categories": [
          {"name": "fielding", "stats": [{"abbreviation": "E", "displayValue": "1"}]},
          {"name": "batting", "stats": [{"abbreviation": "AVG", "displayValue": ".274"}, {"abbreviation": "HR", "displayValue": "4"},
            {"abbreviation": "RBI", "displayValue": "11"}]}]}}
        """;

    [Fact]
    public async Task Live_baseball_scoreboard_skips_core_season_stats_and_assembles_AtBat_on_details_open()
    {
        var (game, provider, handler) = await LiveBaseballAsync(ChourioStatistics);

        Assert.DoesNotContain(handler.Requests, request => request.RequestUri!.AbsoluteUri == ChourioPostseason);
        Assert.Equal(new ProviderSituation("Blake Snell pitches to Jackson Chourio", Balls: 0, Strikes: 0, Outs: 0,
            Batter: new SituationPlayer("Jackson Chourio", "MIL", "LF",
                "https://a.espncdn.com/i/headshots/mlb/players/full/4917869.png", "0-0")
            {
                ShortName = "J. Chourio", Id = "4917869",
            },
            Pitcher: new SituationPlayer("Blake Snell", "LAD", "SP",
                "https://a.espncdn.com/i/headshots/mlb/players/full/33748.png", "0.0 IP, 0 ER, 0 H, 0 BB")
            {
                ShortName = "B. Snell", Id = "33748",
            }), game.Situation);

        var mlb = new League { Key = "baseball/mlb", Name = "MLB", Sport = Sport.Baseball };
        var details = await provider.FetchGameDetailsAsync(mlb, game.Id, CancellationToken.None);

        Assert.NotNull(details);
        Assert.Contains(handler.Requests, request => request.RequestUri!.AbsoluteUri == ChourioPostseason);
        Assert.Equal(2, details.AtBat.Count);
        Assert.Equal(("At bat", "Jackson Chourio", "MIL", "LF"),
            (details.AtBat[0].Role, details.AtBat[0].Name, details.AtBat[0].Team, details.AtBat[0].Position));
        Assert.Equal([
            new GameAtBatStat("Today", "0-0"),
            new GameAtBatStat("AVG", ".274"),
            new GameAtBatStat("HR", "4"),
            new GameAtBatStat("RBI", "11"),
        ], details.AtBat[0].Stats);
        Assert.Equal(("Pitching", "Blake Snell", "LAD", "SP"),
            (details.AtBat[1].Role, details.AtBat[1].Name, details.AtBat[1].Team, details.AtBat[1].Position));
        Assert.Equal([new GameAtBatStat("Today", "0.0 IP, 0 ER, 0 H, 0 BB")], details.AtBat[1].Stats);
    }

    [Fact]
    public async Task A_batter_whose_season_cant_be_had_still_bats()
    {
        var (game, provider, handler) = await LiveBaseballAsync(StubHttpHandler.ServerError);
        var mlb = new League { Key = "baseball/mlb", Name = "MLB", Sport = Sport.Baseball };

        var details = await provider.FetchGameDetailsAsync(mlb, game.Id, CancellationToken.None);

        Assert.NotNull(details);
        Assert.Contains(handler.Requests, request => request.RequestUri!.AbsoluteUri == ChourioPostseason);
        Assert.Equal("Jackson Chourio", details.AtBat[0].Name);
        Assert.Equal([new GameAtBatStat("Today", "0-0")], details.AtBat[0].Stats);
    }

    [Fact]
    public async Task Live_baseball_game_says_which_bases_have_runners_on()
    {
        // The live game had nobody on base, so a runner is put on second.
        var body = Fixture("mlb-live.json").Replace("\"onSecond\": false", "\"onSecond\": true");
        var provider = ProviderOver(StubHttpHandler.Returning(body));

        var game = Assert.Single(await provider.FetchScoreboardAsync("baseball/mlb", CancellationToken.None));

        Assert.Equal((false, true, false), (game.Situation?.OnFirst, game.Situation?.OnSecond, game.Situation?.OnThird));
    }

    [Fact]
    public async Task Scheduled_game_carries_its_status()
    {
        var game = Assert.Single(await FetchFixtureAsync("nfl-scheduled-odds.json", Nfl));

        Assert.Equal(ProviderStatus.Scheduled, game.Status);
    }

    [Fact]
    public async Task Soccer_game_carries_its_goals_and_cards_in_order_and_its_last_goal()
    {
        var games = await FetchFixtureAsync("soccer-eng1-goals-and-cards.json", "soccer/eng.1");

        var game = Assert.Single(games, g => g.Id == "740656");
        Assert.Equal([
            new ProviderKeyEvent(KeyEventKind.Goal, "ARS", "Declan Rice", "38'"),
            new ProviderKeyEvent(KeyEventKind.YellowCard, "WHU", "Crysencio Summerville", "58'"),
            new ProviderKeyEvent(KeyEventKind.PenaltyGoal, "ARS", "Bukayo Saka", "67'"),
            new ProviderKeyEvent(KeyEventKind.YellowCard, "WHU", "Lucas Paquetá", "69'"),
        ], game.KeyEvents);
        Assert.Equal(new ProviderScoringPlay("ARS", "Penalty: Bukayo Saka", null, "67'"), game.LastScore);
    }

    [Fact]
    public async Task Soccer_card_without_a_named_player_is_still_listed()
    {
        var games = await FetchFixtureAsync("soccer-eng1-goals-and-cards.json", "soccer/eng.1");

        var game = Assert.Single(games, g => g.Id == "740660");
        Assert.Equal(new ProviderKeyEvent(KeyEventKind.RedCard, "CHE", null, "90'+7'"), game.KeyEvents[^1]);
        Assert.Equal(new ProviderScoringPlay("CHE", "Goal: Estêvão", null, "90'+5'"), game.LastScore);
    }

    [Fact]
    public async Task Basic_scoreboards_do_not_request_summaries()
    {
        var handler = StubHttpHandler.Serving(
            ("https://espn.test/sports/football/nfl/scoreboard", Fixture("nfl.json")));

        Assert.NotEmpty(await ProviderOver(handler).FetchScoreboardAsync(Nfl, CancellationToken.None));
        Assert.All(handler.Requests, request => Assert.Contains("/scoreboard?", request.RequestUri!.AbsoluteUri));
    }

    [Fact]
    public async Task Top_events_are_listed_by_game_id_and_tennis_matches_by_their_competition_id()
    {
        var body = await File.ReadAllTextAsync(Path.Combine(AppContext.BaseDirectory, "Fixtures", "Espn", "top-events.json"), TestContext.Current.CancellationToken);
        var handler = StubHttpHandler.Returning(body);
        var provider = ProviderOver(handler);

        var top = await provider.FetchTopEventsAsync(CancellationToken.None);

        // The tournament's id ("315-2026") comes too, though no game has it.
        Assert.Equal(new HashSet<string> { "401892504", "401892505", "315-2026", "184958", "184955" }, top.ToHashSet());
        Assert.StartsWith("https://site.web.api.espn.com/apis/personalized/v2/scoreboard/header?",
            Assert.Single(handler.Requests).RequestUri!.AbsoluteUri);
    }

    // Tennis: each event is a tournament, its matches under its groupings (singles, doubles).
    private const string Wta = "tennis/wta";

    [Fact]
    public async Task Tennis_gives_one_game_per_main_draw_singles_match_with_both_sides_known()
    {
        var games = await FetchFixtureAsync("tennis-wta.json", Wta);

        // Left out: a qualifying match (187134), doubles (185748, 185788) and matches with a side still TBD (185779, 185781).
        Assert.Equal(["185706", "185732", "185733", "185776", "185777"], games.Select(g => g.Id).Order());
    }

    [Fact]
    public async Task A_live_tennis_match_has_its_players_sets_won_and_games_in_each_set()
    {
        var games = await FetchFixtureAsync("tennis-wta.json", Wta);

        var match = Assert.Single(games, g => g.Id == "185777");
        Assert.Equal((Wta, new DateTimeOffset(2026, 10, 30, 20, 20, 0, TimeSpan.Zero), ProviderStatus.InProgress, 3),
            (match.LeagueKey, match.StartTime, match.Status, match.Period));
        Assert.Equal(new ProviderTeam("A. Tubello", "Alice Tubello", "https://a.espncdn.com/i/teamlogos/countries/500/fra.png", 1), match.Sides().Home);
        Assert.Equal(new ProviderTeam("J. Ortenzi", "Jazmin Ortenzi", "https://a.espncdn.com/i/teamlogos/countries/500/arg.png", 1), match.Sides().Away);
        // The third set is still being played, so it has no winner yet.
        Assert.Equal([new ProviderSet(2, 6, HomeWon: false), new ProviderSet(6, 2, HomeWon: true), new ProviderSet(1, 3)], match.Sets);
        Assert.Null(match.EarlyEnding);
    }

    [Fact]
    public async Task A_live_tennis_match_has_its_server_in_possession()
    {
        var games = await FetchFixtureAsync("tennis-wta.json", Wta);

        var match = Assert.Single(games, g => g.Id == "185777");
        Assert.Equal(new ProviderSituation(null, Possession: "A. Tubello"), match.Situation);
        Assert.All(games.Where(g => g.Status != ProviderStatus.InProgress), g => Assert.Null(g.Situation));
    }

    [Fact]
    public async Task A_tennis_match_is_at_its_tournament_in_its_city_on_its_court_and_noted_with_its_round()
    {
        var games = await FetchFixtureAsync("tennis-wta.json", Wta);

        var match = Assert.Single(games, g => g.Id == "185777");
        Assert.Equal(new ProviderVenue("Curitiba Open", "Curitiba, Brazil", null, null, Court: "Quadra Central"), match.Venue);
        // The round in tennis's shorthand, so the note fits on the event panel's one line.
        Assert.Equal("Curitiba Open · QF", match.Note);
        // A match with no court named yet has none.
        Assert.Null(Assert.Single(games, g => g.Id == "185706").Venue!.Court);
    }

    [Theory]
    [InlineData("Round 1", "R1")]
    [InlineData("Round 2", "R2")]
    [InlineData("Round of 16", "R16")]
    [InlineData("Quarterfinal", "QF")]
    [InlineData("Semifinal", "SF")]
    [InlineData("Final", "Final")]
    [InlineData("Third Place", "Third Place")]
    public async Task A_tennis_rounds_note_is_in_shorthand(string round, string shorthand)
    {
        var handler = StubHttpHandler.Returning(Fixture("tennis-wta.json").Replace("\"displayName\": \"Quarterfinal\"", $"\"displayName\": \"{round}\""));

        var games = await ProviderOver(handler).FetchScoreboardAsync(Wta, CancellationToken.None);

        Assert.Equal($"Curitiba Open · {shorthand}", Assert.Single(games, g => g.Id == "185777").Note);
    }

    [Fact]
    public async Task A_tiebreak_set_carries_both_sides_tiebreak_points()
    {
        var games = await FetchFixtureAsync("tennis-wta.json", Wta);

        var match = Assert.Single(games, g => g.Id == "185732");
        Assert.Equal(ProviderStatus.Final, match.Status);
        Assert.Equal([new ProviderSet(7, 5, HomeWon: true), new ProviderSet(7, 6, HomeTiebreak: 7, AwayTiebreak: 2, HomeWon: true)], match.Sets);
        Assert.Equal((2, 0), (match.Sides().Home.Score, match.Sides().Away.Score));
    }

    [Fact]
    public async Task A_retirement_is_Final_and_names_the_side_that_advances_counting_the_sets_it_finished()
    {
        var games = await FetchFixtureAsync("tennis-wta.json", Wta);

        var match = Assert.Single(games, g => g.Id == "185776");
        Assert.Equal(ProviderStatus.Final, match.Status);
        Assert.Equal(new ProviderEarlyEnding(EarlyEndingReason.Retired, "N. Leme Da Silva"), match.EarlyEnding);
        // ESPN marks no winner for the 7-5 set the match stopped after, but it was finished.
        Assert.Equal([new ProviderSet(5, 7, HomeWon: false)], match.Sets);
        Assert.Equal((0, 1), (match.Sides().Home.Score, match.Sides().Away.Score));
    }

    [Fact]
    public async Task A_walkover_is_Final_with_no_score_and_names_the_side_that_advances()
    {
        var games = await FetchFixtureAsync("tennis-wta.json", Wta);

        var match = Assert.Single(games, g => g.Id == "185706");
        Assert.Equal(ProviderStatus.Final, match.Status);
        Assert.Equal(new ProviderEarlyEnding(EarlyEndingReason.Walkover, "C. Liu"), match.EarlyEnding);
        Assert.Equal(((int?)null, (int?)null), (match.Sides().Home.Score, match.Sides().Away.Score));
        Assert.Empty(match.Sets);
    }

    [Fact]
    public async Task A_retirement_with_no_winner_marked_still_ended_early()
    {
        var handler = StubHttpHandler.Returning(Fixture("tennis-wta.json").Replace("\"winner\": true", "\"winner\": false"));

        var games = await ProviderOver(handler).FetchScoreboardAsync(Wta, CancellationToken.None);

        Assert.Equal(new ProviderEarlyEnding(EarlyEndingReason.Retired, null), Assert.Single(games, g => g.Id == "185776").EarlyEnding);
    }

    [Fact]
    public async Task A_suspended_tennis_match_is_suspended()
    {
        var handler = StubHttpHandler.Returning(Fixture("tennis-wta.json").Replace("STATUS_IN_PROGRESS", "STATUS_SUSPENDED"));

        var games = await ProviderOver(handler).FetchScoreboardAsync(Wta, CancellationToken.None);

        Assert.Equal(ProviderStatus.Suspended, Assert.Single(games, g => g.Id == "185777").Status);
    }
}
