using ScoreMap.Server.GameFeed;
using ScoreMap.Server.Games;
using ScoreMap.Server.Scenarios;
using ScoreMap.Server.Tests.Support;

namespace ScoreMap.Server.Tests.Scenarios;

public sealed class ScenarioReaderTests : IDisposable
{
    private static readonly League[] Leagues =
    [
        new() { Key = "football/nfl", Name = "NFL", Sport = Sport.Football },
        new() { Key = "soccer/eng.1", Name = "Premier League", Sport = Sport.Soccer },
        new() { Key = "baseball/mlb", Name = "MLB", Sport = Sport.Baseball },
        new() { Key = "cricket/8048", Name = "IPL", Sport = Sport.Cricket },
        new() { Key = "tennis/atp", Name = "ATP", Sport = Sport.Tennis },
    ];

    // A slice of the venue list: two neutral sites for every league, and Lambeau Field, home to the
    // Packers in the NFL alone, as ESPN gives it.
    private static readonly ScenarioVenue[] Venues =
    [
        ScenarioTestVenues.Neutral("Arrowhead Stadium", "Kansas City", "MO", "USA", Leagues),
        ScenarioTestVenues.Neutral("Allianz Stadium", "Sydney", "NSW", "Australia", Leagues),
        new("Lambeau Field", [new ScenarioVenueLeague("NFL", "3798", "Green Bay", "WI", "USA", ["Green Bay Packers"])], []),
    ];

    private readonly string _folder = Path.Combine(Path.GetTempPath(), $"scoremap-scenario-reader-{Guid.NewGuid():N}");

    public ScenarioReaderTests() => Directory.CreateDirectory(_folder);

    public void Dispose() => Directory.Delete(_folder, recursive: true);

    [Theory]
    [InlineData("-40m", -40 * 60)]
    [InlineData("2h", 2 * 3600)]
    [InlineData("1h30m", 90 * 60)]
    [InlineData("90s", 90)]
    [InlineData("-1h0m5s", -3605)]
    [InlineData("+15m", 15 * 60)]
    [InlineData("0", 0)]
    public void A_games_start_is_read_relative_to_the_scenario_start(string startsIn, int seconds)
    {
        var scenario = Read(Game(startsIn: startsIn));

        Assert.Equal(TimeSpan.FromSeconds(seconds), Assert.Single(scenario.Games).StartsIn);
    }

    [Fact]
    public void A_game_is_reported_at_its_start_after_the_scenario_started()
    {
        var scenario = Read(Game(startsIn: "-40m"));
        var startedAt = new DateTimeOffset(2026, 10, 4, 18, 0, 0, TimeSpan.Zero);

        var game = Assert.Single(scenario.Games).ToProviderGame(startedAt);

        Assert.Equal(new DateTimeOffset(2026, 10, 4, 17, 20, 0, TimeSpan.Zero), game.StartTime);
    }

    [Fact]
    public void Leagues_are_named_by_name_or_key_and_games_without_an_id_are_numbered_within_the_scenario()
    {
        var scenario = Read(Game(league: "premier league"), Game(league: "football/nfl"));

        Assert.Equal(["soccer/eng.1", "football/nfl"], scenario.Games.Select(g => g.LeagueKey));
        Assert.Equal(["sample-1", "sample-2"], scenario.Games.Select(g => g.Id));
    }

    [Theory]
    [InlineData("upcoming", ProviderStatus.Scheduled)]
    [InlineData("live", ProviderStatus.InProgress)]
    [InlineData("delayed", ProviderStatus.Delayed)]
    [InlineData("final", ProviderStatus.Final)]
    [InlineData("postponed", ProviderStatus.Postponed)]
    [InlineData("suspended", ProviderStatus.Suspended)]
    [InlineData("canceled", ProviderStatus.Canceled)]
    public void Every_status_can_be_written(string status, ProviderStatus expected)
    {
        var scenario = Read(Game(status: status));

        Assert.Equal(expected, Assert.Single(scenario.Games).Status);
    }

    [Fact]
    public void A_live_game_can_be_at_a_break()
    {
        var scenario = Read(Game(status: "live", extra: """, "period": 2, "phase": "break" """));

        var game = Assert.Single(scenario.Games);
        Assert.Equal(ProviderPeriodPhase.Break, game.Phase);
        Assert.Equal(2, game.Period);
    }

    [Fact]
    public void An_unknown_phase_is_rejected()
    {
        var error = Assert.Throws<ScenarioFileException>(() => Read(Game(extra: """, "phase": "nap" """)));

        Assert.Contains("unknown phase \"nap\"", error.Message);
    }

    [Fact]
    public void A_cricket_teams_innings_can_be_written()
    {
        var scenario = Read(Game(league: "IPL", status: "live", extra: """, "period": 2, "clock": "18.2" """,
            home: """{ "name": "Mumbai Indians", "abbreviation": "MI", "score": 158, "innings": { "wickets": 6, "overs": "18.2", "overLimit": 20, "target": 175 } }""",
            away: """{ "name": "Chennai Super Kings", "abbreviation": "CSK", "score": 174, "innings": { "wickets": 7 } }"""));

        var game = Assert.Single(scenario.Games).ToProviderGame(DateTimeOffset.UnixEpoch);
        Assert.Equal(new ProviderInnings(6, "18.2", 20, 175), game.Sides().Home.Innings);
        Assert.Equal(new ProviderInnings(7), game.Sides().Away.Innings);
    }

    [Fact]
    public void A_baseball_games_outs_and_runners_on_base_can_be_written()
    {
        var scenario = Read(Game(league: "MLB", status: "live",
            extra: """, "period": 9, "phase": "inningBottom", "situation": { "outs": 2, "onFirst": true, "onThird": true } """));

        var game = Assert.Single(scenario.Games).ToProviderGame(DateTimeOffset.UnixEpoch);
        Assert.Equal(new ProviderSituation(null, Outs: 2, OnFirst: true, OnThird: true), game.Situation);
    }

    [Theory]
    [InlineData("""{ "name": "Arrowhed Stadium", "city": "Kansas City" }""", "unknown venue \"Arrowhed Stadium\" in Kansas City")]
    [InlineData("""{ "name": "Allianz Stadium", "city": "Melbourne" }""", "\"Allianz Stadium\" in Melbourne", "NFL's games there in \"Sydney\"")]
    [InlineData("""{ "name": "Arrowhead Stadium", "city": "Kansas City", "country": "Canada" }""", "Arrowhead Stadium", "country \"Canada\"", "\"USA\"")]
    [InlineData("""{ "name": "Arrowhead Stadium", "city": "Kansas City", "notInVenueList": true }""", "Arrowhead Stadium", "is in the venue list", "notInVenueList")]
    public void A_venue_not_as_the_venue_list_has_it_is_rejected(string venue, params string[] messageParts)
    {
        var error = Assert.Throws<ScenarioFileException>(() => Read(Game(venue: venue)));

        Assert.Contains("game 1", error.Message);
        foreach (var part in messageParts)
            Assert.Contains(part, error.Message);
    }

    [Fact]
    public void An_unknown_venue_says_how_to_keep_it_deliberately()
    {
        var error = Assert.Throws<ScenarioFileException>(() => Read(Game(venue: """{ "name": "Nowhere Park", "city": "Reykjavík" }""")));

        Assert.Contains("\"notInVenueList\": true", error.Message);
    }

    [Fact]
    public void A_venue_marked_as_deliberately_not_in_the_venue_list_is_kept()
    {
        var scenario = Read(Game(venue: """{ "name": "Imaginary Fields Arena", "city": "Reykjavík", "country": "Iceland", "notInVenueList": true }"""));

        Assert.Equal(new ProviderVenue("Imaginary Fields Arena", "Reykjavík", null, "Iceland"), Assert.Single(scenario.Games).Venue);
    }

    [Fact]
    public void A_venue_from_the_list_can_be_written_with_just_its_name()
    {
        var scenario = Read(Game(venue: """{ "name": "Allianz Stadium" }"""));

        Assert.Equal(new ProviderVenue("Allianz Stadium", "Sydney", "NSW", "Australia"), Assert.Single(scenario.Games).Venue);
    }

    [Fact]
    public void A_written_game_is_at_its_venue_as_its_leagues_games_there_have_it_with_ESPNs_id()
    {
        var scenario = Read(Game(venue: """{ "name": "Lambeau Field" }""", home: """{ "name": "Green Bay Packers", "abbreviation": "GB" }"""));

        Assert.Equal(new ProviderVenue("Lambeau Field", "Green Bay", "WI", "USA", "3798"), Assert.Single(scenario.Games).Venue);
    }

    [Fact]
    public void A_written_game_in_a_league_that_doesnt_play_at_its_venue_is_rejected()
    {
        var error = Assert.Throws<ScenarioFileException>(() => Read(Game(league: "MLB", venue: """{ "name": "Lambeau Field" }""")));

        Assert.Contains("where MLB doesn't play", error.Message);
        Assert.Contains("NFL", error.Message);
    }

    [Fact]
    public void A_written_game_at_home_at_another_teams_venue_is_rejected()
    {
        var error = Assert.Throws<ScenarioFileException>(() => Read(Game(venue: """{ "name": "Lambeau Field" }""")));

        Assert.Contains("Kansas City Chiefs at home", error.Message);
        Assert.Contains("home to Green Bay Packers", error.Message);
    }

    [Fact]
    public void Written_out_games_need_the_venue_list_to_check_their_venues_against()
    {
        File.WriteAllText(Path.Combine(_folder, "sample.json"), $$"""{ "games": [ {{Game()}} ] }""");

        var error = Assert.Throws<ScenarioFileException>(() => ScenarioReader.Read(_folder, "sample", Leagues));

        Assert.Contains("no venue list", error.Message);
    }

    [Fact]
    public void A_slow_start_is_read_as_a_wait_and_is_none_when_left_out()
    {
        File.WriteAllText(Path.Combine(_folder, "slow.json"), $$"""{ "slowStart": "1m30s", "games": [ {{Game()}} ] }""");

        Assert.Equal(TimeSpan.FromSeconds(90), ScenarioReader.Read(_folder, "slow", Leagues, Venues).SlowStart);
        Assert.Equal(TimeSpan.Zero, Read(Game()).SlowStart);
    }

    [Theory]
    [InlineData("soon")]
    [InlineData("-5s")]
    public void A_slow_start_that_isnt_a_wait_is_rejected(string slowStart)
    {
        File.WriteAllText(Path.Combine(_folder, "slow.json"), $$"""{ "slowStart": "{{slowStart}}", "games": [ {{Game()}} ] }""");

        var error = Assert.Throws<ScenarioFileException>(() => ScenarioReader.Read(_folder, "slow", Leagues, Venues));

        Assert.Contains($"slowStart is \"{slowStart}\"", error.Message);
    }

    [Theory]
    [InlineData("ATP", "live", "\"sets\": [null]", "set 1")]
    [InlineData("ATP", "live", "\"sets\": [{\"home\": -1, \"away\": 0}]", "set 1")]
    [InlineData("ATP", "live", "\"sets\": [{\"home\": 3}]", "set 1")]
    [InlineData("ATP", "live", "\"earlyEnding\": {\"reason\": \"retired\"}", "Final")]
    [InlineData("ATP", "final", "\"earlyEnding\": {\"reason\": \"injured\"}", "reason")]
    [InlineData("NFL", "live", "\"sets\": [{\"home\": 6, \"away\": 4}]", "tennis")]
    public void Invalid_written_tennis_details_report_the_game_and_problem(string league, string status, string details, string problem)
    {
        var error = Assert.Throws<ScenarioFileException>(() => Read(Game(league: league, status: status, extra: ", " + details)));

        Assert.Contains("game 1", error.Message);
        Assert.Contains(problem, error.Message);
    }

    [Fact]
    public void A_tennis_timeline_cannot_remove_a_won_set()
    {
        var game = Game(league: "ATP", status: "live", extra: """, "sets": [{ "home": 6, "away": 4, "homeWon": true }]""");
        File.WriteAllText(Path.Combine(_folder, "sample.json"), $$"""
            { "games": [ {{game}} ], "timeline": { "length": "1m", "changes": [
              { "at": "10s", "game": "sample-1", "sets": [{ "home": 0, "away": 0 }] }
            ] } }
            """);

        var error = Assert.Throws<ScenarioFileException>(() => ScenarioReader.Read(_folder, "sample", Leagues, Venues));

        Assert.Contains("timeline change 1", error.Message);
        Assert.Contains("go down", error.Message);
    }

    [Fact]
    public void A_written_team_takes_its_location_and_nickname_from_the_team_list_by_name_else_abbreviation()
    {
        File.WriteAllText(Path.Combine(_folder, "sample.json"),
            $$"""{ "games": [ {{Game(away: """{ "name": "Bills", "abbreviation": "BUF" }""")}} ] }""");
        var teams = new ScenarioTeamList(new Dictionary<string, IReadOnlyList<ScenarioTeam>>
        {
            ["NFL"] =
            [
                new("Kansas City Chiefs", "KC", null, Location: "Kansas City", Nickname: "Chiefs"),
                new("Buffalo Bills", "BUF", null, Location: "Buffalo", Nickname: "Bills"),
            ],
        });

        var game = Assert.Single(ScenarioReader.Read(_folder, "sample", Leagues, Venues, teams).Games).ToProviderGame(DateTimeOffset.UnixEpoch);

        Assert.Equal(("Kansas City", "Chiefs"), (game.Sides().Home.Location, game.Sides().Home.Nickname));
        Assert.Equal(("Buffalo", "Bills"), (game.Sides().Away.Location, game.Sides().Away.Nickname));
    }

    [Fact]
    public void A_written_team_without_a_team_list_has_no_location_or_nickname()
    {
        var game = Assert.Single(Read(Game()).Games).ToProviderGame(DateTimeOffset.UnixEpoch);

        Assert.Equal((null, null), (game.Sides().Home.Location, game.Sides().Home.Nickname));
    }

    private Scenario Read(params string[] games)
    {
        File.WriteAllText(Path.Combine(_folder, "sample.json"), $$"""{ "games": [ {{string.Join(", ", games)}} ] }""");
        return ScenarioReader.Read(_folder, "sample", Leagues, Venues);
    }

    private const string Arrowhead = """{ "name": "Arrowhead Stadium", "city": "Kansas City", "region": "MO", "country": "USA" }""";

    private const string Chiefs = """{ "name": "Kansas City Chiefs", "abbreviation": "KC" }""";

    private const string Bills = """{ "name": "Buffalo Bills", "abbreviation": "BUF" }""";

    private static string Game(
        string league = "NFL", string startsIn = "0", string status = "upcoming", string extra = "", string venue = Arrowhead,
        string home = Chiefs, string away = Bills) => $$"""
        {
          "league": "{{league}}",
          "home": {{home}},
          "away": {{away}},
          "venue": {{venue}},
          "startsIn": "{{startsIn}}",
          "status": "{{status}}"{{extra}}
        }
        """;
}
