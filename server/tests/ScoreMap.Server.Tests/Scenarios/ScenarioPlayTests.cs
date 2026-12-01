using ScoreMap.Server.GameFeed;
using ScoreMap.Server.Games;
using ScoreMap.Server.Scenarios;
using ScoreMap.Server.Tests.Support;

namespace ScoreMap.Server.Tests.Scenarios;

/// <summary>
/// Play (<c>"play": true</c>), read from a scenario file and played from the scenario's
/// start with a fixed random seed. Most tests watch it as a browser does at 6× (the feed every second
/// of real time, so every 6 s on the scenario clock), where a busy globe has a score every few seconds
/// and games finish (and new ones arrive) every few minutes.
/// </summary>
public sealed class ScenarioPlayTests : IDisposable
{
    internal static readonly League[] Leagues =
    [
        new() { Key = "football/nfl", Name = "NFL", Sport = Sport.Football, PlannedLength = TimeSpan.FromMinutes(195) },
        new() { Key = "football/college-football", Name = "NCAA Football", Sport = Sport.Football, PlannedLength = TimeSpan.FromMinutes(210) },
        new() { Key = "basketball/nba", Name = "NBA", Sport = Sport.Basketball, PlannedLength = TimeSpan.FromMinutes(150) },
        new() { Key = "basketball/mens-college-basketball", Name = "NCAA Men's Basketball", Sport = Sport.Basketball, RegulationPeriods = 2, PeriodMinutes = 20, PlannedLength = TimeSpan.FromHours(2) },
        new() { Key = "baseball/mlb", Name = "MLB", Sport = Sport.Baseball, PlannedLength = TimeSpan.FromHours(3) },
        new() { Key = "hockey/nhl", Name = "NHL", Sport = Sport.Hockey, PlannedLength = TimeSpan.FromMinutes(150) },
        new() { Key = "soccer/usa.1", Name = "MLS", Sport = Sport.Soccer, PlannedLength = TimeSpan.FromHours(2) },
        new() { Key = "soccer/eng.1", Name = "Premier League", Sport = Sport.Soccer, PlannedLength = TimeSpan.FromHours(2) },
        new() { Key = "soccer/uefa.champions", Name = "Champions League", Sport = Sport.Soccer, PlannedLength = TimeSpan.FromHours(2) },
        new() { Key = "soccer/fifa.world", Name = "World Cup", Sport = Sport.Soccer, PlannedLength = TimeSpan.FromHours(2) },
        new() { Key = "cricket/8048", Name = "IPL", Sport = Sport.Cricket, PlannedLength = TimeSpan.FromMinutes(210) },
        new() { Key = "rugby/180659", Name = "Six Nations", Sport = Sport.Rugby, PlannedLength = TimeSpan.FromHours(2) },
    ];

    // 120 venues around the world, the first 10 of them also in "london".
    internal static readonly ScenarioVenue[] Venues = Enumerable.Range(1, 120)
        // Neutral sites for every league here, and NCAA Softball, which a test adds.
        .Select(n => ScenarioTestVenues.Neutral($"Stadium {n}", $"City {n}", null, "Somewhere",
            [.. Leagues, new League { Key = "baseball/college-softball", Name = "NCAA Softball", Sport = Sport.Baseball }],
            n <= 10 ? ["worldwide", "london"] : ["worldwide"]))
        .ToArray();

    // Twenty made-up teams in each league, named for it ("NFL team 1"): room for 120 games at a time,
    // so with 60 games showing, play has to steer clear of the teams already playing.
    internal static readonly ScenarioTeamList Teams = TeamsFor(Leagues);

    private static ScenarioTeamList TeamsFor(IReadOnlyList<League> leagues) => new(leagues.ToDictionary(
        l => l.Name,
        l => (IReadOnlyList<ScenarioTeam>)Enumerable.Range(1, 20).Select(n => new ScenarioTeam($"{l.Name} team {n}", $"T{n}", null)).ToList()));

    // The most a team plausibly scores in a whole game (as in ScenarioGameMakerTests).
    private static readonly Dictionary<Sport, int> MostPoints = new()
    {
        [Sport.Football] = 50,
        [Sport.Basketball] = 140,
        [Sport.Baseball] = 12,
        [Sport.Hockey] = 8,
        [Sport.Soccer] = 6,
        [Sport.Cricket] = 260,
        [Sport.Rugby] = 60,
    };

    private const string SixtyLiveGames = """{ "fill": { "count": 60, "group": "worldwide" }, "play": true }""";

    private static readonly DateTimeOffset StartedAt = new(2026, 10, 4, 18, 0, 0, TimeSpan.Zero);

    private readonly string _folder = Path.Combine(Path.GetTempPath(), $"scoremap-scenario-play-{Guid.NewGuid():N}");

    public ScenarioPlayTests() => Directory.CreateDirectory(_folder);

    public void Dispose() => Directory.Delete(_folder, recursive: true);

    [Fact]
    public void Live_games_score_change_periods_go_to_breaks_and_finish()
    {
        var feed = Watched(Read(SixtyLiveGames), TimeSpan.FromMinutes(10));

        var byGame = feed.SelectMany(games => games).GroupBy(game => game.Id).ToList();
        Assert.Contains(byGame, game => game.Select(Points).Distinct().Count() > 1);
        Assert.Contains(byGame, game => game.Select(g => g.Period).Distinct().Count() > 1);
        Assert.Contains(byGame, game => game.Any(g => g.Phase == ProviderPeriodPhase.Break));
        Assert.Contains(byGame, game => game.First().Status == ProviderStatus.InProgress && game.Last().Status == ProviderStatus.Final);
    }

    [Fact]
    public void Across_60_live_games_a_score_changes_every_few_seconds()
    {
        var feed = Watched(Read(SixtyLiveGames), TimeSpan.FromMinutes(10));

        var scoredAt = new List<int>();
        for (var s = 1; s < feed.Count; s++)
        {
            var before = feed[s - 1].ToDictionary(game => game.Id, Points);
            if (feed[s].Any(game => before.TryGetValue(game.Id, out var points) && Points(game) > points))
                scoredAt.Add(s);
        }
        var gaps = scoredAt.Zip(scoredAt.Skip(1), (a, b) => b - a).Prepend(scoredAt[0]);
        Assert.True(gaps.Max() <= 15, $"the longest wait for a score was {gaps.Max()} s");
        Assert.True(scoredAt.Count >= 600 / 3, $"only {scoredAt.Count} seconds of 600 had a score");
    }

    [Fact]
    public void Scores_stay_believable_for_each_sport()
    {
        var feed = Watched(Read(SixtyLiveGames), TimeSpan.FromMinutes(30));

        var leagues = Leagues.ToDictionary(league => league.Key);
        Assert.All(feed.SelectMany(games => games), game =>
        {
            var most = MostPoints[leagues[game.LeagueKey].Sport];
            Assert.InRange(game.Sides().Home.Score ?? 0, 0, most);
            Assert.InRange(game.Sides().Away.Score ?? 0, 0, most);
        });
    }

    [Fact]
    public void Games_in_sports_without_draws_dont_finish_level()
    {
        var feed = Watched(Read(SixtyLiveGames), TimeSpan.FromMinutes(30));

        var leagues = Leagues.ToDictionary(league => league.Key);
        var finals = feed.SelectMany(games => games)
            .Where(game => game.Status == ProviderStatus.Final && leagues[game.LeagueKey].Sport is not (Sport.Soccer or Sport.Rugby))
            .ToList();
        Assert.NotEmpty(finals);
        Assert.All(finals, game => Assert.NotEqual(game.Sides().Home.Score, game.Sides().Away.Score));
    }

    [Fact]
    public void A_rugby_score_goes_up_by_a_penalty_or_drop_goal_a_try_or_a_converted_try()
    {
        // At 1×, so the feed is every step of play.
        var feed = Watched(Read(SixtyLiveGames), TimeSpan.FromMinutes(30), speed: 1);

        var steps = feed.SelectMany(games => games).Where(game => game.LeagueKey == "rugby/180659" && game.Status != ProviderStatus.Scheduled)
            .GroupBy(game => game.Id)
            .SelectMany(game => game.Zip(game.Skip(1)).SelectMany(pair => new[]
            {
                (pair.Second.Sides().Home.Score ?? 0) - (pair.First.Sides().Home.Score ?? 0),
                (pair.Second.Sides().Away.Score ?? 0) - (pair.First.Sides().Away.Score ?? 0),
            }))
            .Where(step => step != 0)
            .ToList();
        Assert.NotEmpty(steps);
        Assert.All(steps, step => Assert.Contains(step, new[] { 3, 5, 7 }));
    }

    [Fact]
    public void Every_game_Final_since_the_scenario_started_is_kept_for_past_events_after_dropping_out()
    {
        var play = new ScenarioPlay(Read("""{ "fill": { "count": 5, "group": "london" }, "play": true }"""), StartedAt, new Random(7));
        var finished = new Dictionary<string, ProviderGame>();
        for (var at = StartedAt; at <= StartedAt + TimeSpan.FromHours(3); at += TimeSpan.FromSeconds(10))
            foreach (var game in play.GamesAt(at).Where(game => game.Status == ProviderStatus.Final))
                finished[game.Id] = game;

        var kept = play.FinalGamesAt(StartedAt + TimeSpan.FromHours(3));

        // More games finished than show at once, so some have dropped out.
        Assert.True(finished.Count > 5, $"only {finished.Count} games finished");
        Assert.Equal(finished.Keys.Order(), kept.Select(game => game.Id).Order());
        Assert.All(kept, game => Assert.Equal(finished[game.Id], game));
    }

    [Fact]
    public void A_final_game_drops_out_after_a_short_while_and_a_new_game_takes_its_place_at_a_venue_from_the_group()
    {
        // At 1×, so the feed is every second of scenario time.
        var feed = Watched(Read("""{ "fill": { "count": 5, "group": "london" }, "play": true }"""), TimeSpan.FromHours(3), speed: 1);

        var firstFinal = feed.FindIndex(games => games.Any(game => game.Status == ProviderStatus.Final));
        Assert.True(firstFinal > 0, "a game finished");
        var finished = feed[firstFinal].First(game => game.Status == ProviderStatus.Final).Id;
        var goneAt = feed.FindIndex(games => games.All(game => game.Id != finished));
        Assert.Equal(ScenarioPlay.DropsOutAfter, TimeSpan.FromSeconds(goneAt - firstFinal));

        var newGame = Assert.Single(feed[goneAt], game => feed[goneAt - 1].All(before => before.Id != game.Id));
        Assert.Contains(newGame.Status, new[] { ProviderStatus.Scheduled, ProviderStatus.InProgress });
        Assert.Contains("london", Venues.Single(venue => venue.Name == newGame.Venue!.Name).Groups);
        Assert.All(feed, games => Assert.Equal(5, games.Count));
        Assert.All(feed, games => Assert.Equal(games.Count, games.Select(game => game.Venue!.Name).Distinct().Count()));
    }

    [Fact]
    public void New_games_come_from_the_fills_league_shares()
    {
        var feed = Watched(Read("""
            { "fill": { "count": 20, "group": "worldwide", "mix": { "live": 1, "final": 1 }, "leagues": { "NBA": 1, "NHL": 1 } }, "play": true }
            """), TimeSpan.FromMinutes(30));

        var shown = feed.SelectMany(games => games).DistinctBy(game => game.Id).ToList();
        Assert.True(shown.Count > 30, "new games came on");
        Assert.All(shown, game => Assert.Contains(game.LeagueKey, new[] { "basketball/nba", "hockey/nhl" }));
    }

    [Fact]
    public void No_team_is_ever_in_two_games_showing_at_once()
    {
        var feed = Watched(Read(SixtyLiveGames), TimeSpan.FromMinutes(30));

        Assert.True(feed.SelectMany(games => games).Select(game => game.Id).Distinct().Count() > 90, "new games came on");
        Assert.All(feed, games =>
        {
            var teams = games.SelectMany(g => new[] { (g.LeagueKey, g.Sides().Home.FullName), (g.LeagueKey, g.Sides().Away.FullName) }).ToList();
            Assert.Equal(teams.Count, teams.Distinct().Count());
        });
    }

    [Fact]
    public void Play_never_puts_a_written_out_games_teams_in_another_game()
    {
        // NBA team 1 and 2 are written out, and the fill takes all the room left, so play is always short of teams.
        var feed = Watched(Read("""
            {
              "games": [ { "id": "written", "league": "NBA", "home": { "name": "NBA team 1", "abbreviation": "T1", "score": 50 },
                           "away": { "name": "NBA team 2", "abbreviation": "T2", "score": 48 },
                           "venue": { "name": "Stadium 100", "city": "City 100" }, "startsIn": "-1h", "status": "live", "clock": "6:00", "period": 3 } ],
              "fill": { "count": 99, "group": "worldwide" },
              "play": true
            }
            """), TimeSpan.FromMinutes(30));

        // Until it finishes and drops out, which frees its teams.
        var whileShowing = feed.TakeWhile(games => games.Any(game => game.Id == "written")).ToList();
        Assert.True(whileShowing.SelectMany(games => games).Select(game => game.Id).Distinct().Count() > 110, "new games came on while it showed");
        Assert.All(whileShowing.SelectMany(games => games).Where(game => game.Id != "written"), game =>
            Assert.DoesNotContain(new[] { game.Sides().Home.FullName, game.Sides().Away.FullName }, team => team is "NBA team 1" or "NBA team 2"));
    }

    [Fact]
    public void With_every_team_playing_a_finished_games_teams_are_free_for_the_game_that_replaces_it()
    {
        // 100 games, as many as the teams have room for, so each new game needs the teams of the one it replaces.
        var feed = Watched(Read("""{ "fill": { "count": 100, "group": "worldwide" }, "play": true }"""), TimeSpan.FromMinutes(30));

        Assert.All(feed, games => Assert.Equal(100, games.Count));
        Assert.True(feed.SelectMany(games => games).Select(game => game.Id).Distinct().Count() > 130, "new games came on");
        Assert.All(feed, games =>
        {
            var teams = games.SelectMany(g => new[] { (g.LeagueKey, g.Sides().Home.FullName), (g.LeagueKey, g.Sides().Away.FullName) }).ToList();
            Assert.Equal(teams.Count, teams.Distinct().Count());
        });
    }

    [Fact]
    public void Play_keeps_a_game_on_when_no_teams_are_free_to_replace_it()
    {
        // The written-out game's teams aren't in the team list, so when it finishes, replacing it frees none,
        // and the fill has taken every team (20 in each of 12 leagues).
        var feed = Watched(Read("""
            {
              "games": [ { "id": "written", "league": "NBA", "home": { "name": "Made Up Home", "abbreviation": "MUH", "score": 99 },
                           "away": { "name": "Made Up Away", "abbreviation": "MUA", "score": 97 },
                           "venue": { "name": "Stadium 100", "city": "City 100" }, "startsIn": "-2h", "status": "final" } ],
              "fill": { "count": 120, "group": "worldwide" },
              "play": true
            }
            """), TimeSpan.FromMinutes(5), speed: 1);

        Assert.All(feed, games => Assert.Equal(121, games.Count));
        Assert.All(feed, games => Assert.Contains(games, game => game.Id == "written"));
    }

    [Fact]
    public void The_number_of_live_games_stays_roughly_steady_over_10_minutes()
    {
        var feed = Watched(Read(SixtyLiveGames), TimeSpan.FromMinutes(10));

        var finished = feed.SelectMany(games => games).Where(game => game.Status == ProviderStatus.Final).Select(game => game.Id).Distinct();
        Assert.True(finished.Count() >= 10, $"only {finished.Count()} games finished");
                Assert.All(feed, games => Assert.InRange(games.Count(game => game.Status == ProviderStatus.InProgress), 48, 60));
    }

    [Fact]
    public void No_game_goes_back_from_final_or_has_a_score_that_goes_down()
    {
        var feed = Watched(Read(SixtyLiveGames), TimeSpan.FromMinutes(30));

        foreach (var game in feed.SelectMany(games => games).GroupBy(game => game.Id))
        {
            var seen = game.ToList();
            for (var i = 1; i < seen.Count; i++)
            {
                Assert.False(seen[i - 1].Status == ProviderStatus.Final && seen[i].Status != ProviderStatus.Final, $"{game.Key} went back from Final");
                Assert.True((seen[i].Sides().Home.Score ?? 0) >= (seen[i - 1].Sides().Home.Score ?? 0) && (seen[i].Sides().Away.Score ?? 0) >= (seen[i - 1].Sides().Away.Score ?? 0),
                    $"a score of {game.Key} went down");
            }
        }
    }

    [Fact]
    public void A_written_out_score_above_the_sports_usual_is_kept_not_cut_down()
    {
        var scenario = Read("""
            {
              "games": [
                {
                  "id": "goal-fest",
                  "league": "Premier League",
                  "home": { "name": "Arsenal", "abbreviation": "ARS", "score": 9 },
                  "away": { "name": "Chelsea", "abbreviation": "CHE", "score": 7 },
                  "venue": { "name": "Stadium 50", "city": "City 50" },
                  "startsIn": "-30m",
                  "status": "live"
                }
              ],
              "fill": { "count": 1, "group": "london" },
              "play": true
            }
            """);

        var feed = Watched(scenario, TimeSpan.FromMinutes(5));

        Assert.All(feed.Select(games => games.Single(g => g.Id == "goal-fest")), game => Assert.Equal((9, 7), (game.Sides().Home.Score, game.Sides().Away.Score)));
    }

    [Fact]
    public void An_upcoming_game_goes_live_at_its_start_from_nil_nil()
    {
        var scenario = Read("""{ "fill": { "count": 3, "group": "london", "mix": { "upcoming": 1 } }, "play": true }""");
        var play = new ScenarioPlay(scenario, StartedAt, new Random(7));
        var game = scenario.Games[0];

        Assert.Equal(ProviderStatus.Scheduled, play.GamesAt(StartedAt + game.StartsIn - TimeSpan.FromSeconds(1)).Single(g => g.Id == game.Id).Status);
        var started = play.GamesAt(StartedAt + game.StartsIn).Single(g => g.Id == game.Id);
        Assert.Equal((ProviderStatus.InProgress, 1, 0, 0), (started.Status, started.Period, started.Sides().Home.Score, started.Sides().Away.Score));
    }

    [Fact]
    public void With_the_same_seed_the_games_at_a_time_are_the_same_however_often_they_are_asked_for()
    {
        var scenario = Read(SixtyLiveGames);
        var everySecond = new ScenarioPlay(scenario, StartedAt, new Random(3));
        var once = new ScenarioPlay(scenario, StartedAt, new Random(3));
        var at = StartedAt + TimeSpan.FromMinutes(5);
        for (var s = 0; s < 300; s++)
            everySecond.GamesAt(StartedAt + TimeSpan.FromSeconds(s));

        Assert.Equal(everySecond.GamesAt(at).Select(Describe), once.GamesAt(at).Select(Describe));
    }

    [Fact]
    public void With_the_same_seed_the_games_at_a_time_are_the_same_whatever_speed_changes_were_made()
    {
        var scenario = Read(SixtyLiveGames);
        var atOneSpeed = new ScenarioPlay(scenario, StartedAt, new Random(3));
        var changingSpeed = new ScenarioPlay(scenario, StartedAt, new Random(3));
        var at = StartedAt + TimeSpan.FromMinutes(30);
        // Fetched every 250 ms of real time at 1×, then 16×, then 64×, then 2×.
        var reading = StartedAt;
        foreach (var (speed, fetches) in new[] { (1, 400), (16, 100), (64, 50), (2, 200) })
            for (var i = 0; i < fetches && reading < at; i++)
            {
                reading += TimeSpan.FromMilliseconds(250) * speed;
                changingSpeed.GamesAt(reading);
            }
        for (var s = 1; s <= (at - StartedAt).TotalSeconds; s++)
            atOneSpeed.GamesAt(StartedAt + TimeSpan.FromSeconds(s));

        Assert.Equal(atOneSpeed.GamesAt(at).Select(Describe), changingSpeed.GamesAt(at).Select(Describe));
    }

    [Theory]
    [InlineData("Premier League", "63'", 2, "64'")]
    [InlineData("Six Nations", "63'", 2, "64'")]
    [InlineData("NHL", "9:40", 2, "9:3")]
    [InlineData("NBA", "5:10", 2, "5:0")]
    public void A_written_out_live_game_plays_on_from_its_written_period_and_clock(string league, string clock, int period, string soon)
    {
        // Started long enough ago to be at halftime by its start time alone: the written clock wins.
        // Watched for two minutes, as at 1× soccer's clock moves on a minute in about one and a half.
        var scenario = Read($$"""
            {
              "games": [
                { "id": "live", "league": "{{league}}", "home": { "name": "Home", "abbreviation": "HOM" }, "away": { "name": "Away", "abbreviation": "AWY" },
                  "venue": { "name": "Stadium 50", "city": "City 50" }, "startsIn": "-1h5m", "status": "live", "clock": "{{clock}}", "period": {{period}} }
              ],
              "fill": { "count": 1, "group": "london" },
              "play": true
            }
            """);

        var feed = Watched(scenario, TimeSpan.FromMinutes(2), speed: 1);

        Assert.Equal((period, clock), (feed[0][0].Period, feed[0][0].DisplayClock));
        Assert.Contains(feed, games => games[0].DisplayClock!.StartsWith(soon) && games[0].Period == period);
    }

    [Fact]
    public void A_softball_game_ends_after_its_7th_inning()
    {
        // In the 6th of a 2-hour game, so it finishes inside the half hour watched at 6×.
        League softballLeague = new() { Key = "baseball/college-softball", Name = "NCAA Softball", Sport = Sport.Baseball, RegulationPeriods = 7, PlannedLength = TimeSpan.FromHours(2) };
        var scenario = Read("""
            {
              "games": [
                { "id": "softball", "league": "NCAA Softball", "home": { "name": "Home", "abbreviation": "HOM" }, "away": { "name": "Away", "abbreviation": "AWY" },
                  "venue": { "name": "Stadium 50", "city": "City 50" }, "startsIn": "-1h40m", "status": "live", "period": 6 }
              ],
              "fill": { "count": 1, "group": "london" },
              "play": true
            }
            """, [softballLeague]);

        var softball = Watched(scenario, TimeSpan.FromMinutes(30))
            .Select(games => games.SingleOrDefault(game => game.Id == "softball"))
            .OfType<ProviderGame>()
            .ToList();

        Assert.Contains(softball, game => game is { Status: ProviderStatus.InProgress, Period: 7 });
        Assert.All(softball, game => Assert.InRange(game.Period ?? 0, 6, 7));
        var final = softball.Last();
        Assert.Equal((ProviderStatus.Final, 7), (final.Status, final.Period));
        Assert.NotEqual(final.Sides().Home.Score, final.Sides().Away.Score);
    }

    [Fact]
    public void Play_never_disrupts_a_game()
    {
        var feed = Watched(Read(SixtyLiveGames), TimeSpan.FromMinutes(30));

        Assert.All(feed.SelectMany(games => games), game =>
            Assert.DoesNotContain(game.Status, new[] { ProviderStatus.Postponed, ProviderStatus.Suspended, ProviderStatus.Canceled }));
    }

    [Fact]
    public void Games_that_start_Final_drop_out_over_a_minute_rather_than_all_at_once()
    {
        // At 1×, so the feed is every second of scenario time.
        var scenario = Read("""{ "fill": { "count": 40, "group": "worldwide", "mix": { "final": 1 } }, "play": true }""");

        var feed = Watched(scenario, ScenarioPlay.DropsOutAfter, speed: 1);

        var goneAt = feed[0].Select(game =>
        {
            var gone = feed.FindIndex(games => games.All(g => g.Id != game.Id));
            Assert.InRange(gone, 1, (int)ScenarioPlay.DropsOutAfter.TotalSeconds);
            return gone;
        }).ToList();
        Assert.True(goneAt.Distinct().Count() >= 20, $"the 40 games dropped out at only {goneAt.Distinct().Count()} different times");
    }

    [Theory]
    [InlineData("""{ "fill": { "count": 2, "group": "london" }, "play": "random" }""", "play is \"random\"", "\"play\": true")]
    [InlineData("""{ "fill": { "count": 2, "group": "london" }, "play": 1 }""", "play is 1", "\"play\": true")]
    [InlineData("""{ "games": [], "play": true }""", "play needs a fill")]
    [InlineData("""{ "fill": { "count": 2, "group": "london" }, "play": true, "timeline": { "length": "1m", "changes": [] } }""",
        "can't have a timeline as well")]
    public void Play_that_cant_be_used_says_why(string json, params string[] messageParts)
    {
        var error = Assert.Throws<ScenarioFileException>(() => Read(json));

        Assert.Contains("Scenario \"sample\"", error.Message);
        foreach (var part in messageParts)
            Assert.Contains(part, error.Message);
    }

    private static string Describe(ProviderGame game) =>
        $"{game.Id} {game.Status} {game.Sides().Home.Score}-{game.Sides().Away.Score} {game.Period} {game.DisplayClock} {game.Phase} {game.Venue?.Name}";

    /// <summary>
    /// The feed every second of real time from the scenario's start, for <paramref name="length"/> of real
    /// time, with the scenario clock at <paramref name="speed"/>.
    /// </summary>
    private static List<IReadOnlyList<ProviderGame>> Watched(Scenario scenario, TimeSpan length, int speed = 6, int seed = 7)
    {
        var play = new ScenarioPlay(scenario, StartedAt, new Random(seed));
        return Enumerable.Range(0, (int)length.TotalSeconds + 1)
            .Select(s => play.GamesAt(StartedAt + TimeSpan.FromSeconds(s) * speed))
            .ToList();
    }

    private static int Points(ProviderGame game) => (game.Sides().Home.Score ?? 0) + (game.Sides().Away.Score ?? 0);

    private Scenario Read(string json) => Read(json, Leagues);

    // For a league kept out of Leagues, as adding one there would change what the other tests' fills draw.
    private Scenario Read(string json, IReadOnlyList<League> leagues)
    {
        File.WriteAllText(Path.Combine(_folder, "sample.json"), json);
        return ScenarioReader.Read(_folder, "sample", leagues, Venues, TeamsFor(leagues));
    }
}
