using System.Net;
using System.Net.Http.Json;
using ScoreMap.Server.Games;
using ScoreMap.Server.Scenarios;
using ScoreMap.Server.Tests.Support;
using static ScoreMap.Server.Tests.Support.TestGames;

namespace ScoreMap.Server.Tests.Scenarios;

/// <summary>
/// The event panel's tabs for a scenario's games: made up from each game, as the selected game's
/// details are for real games from ESPN's summary.
/// </summary>
public class ScenarioEventDetailsTests
{
    private const string Venue = """{ "name": "Test Ground", "city": "Somewhere", "notInVenueList": true }""";

    private static string OneGame(string league, string home, string away, string state) => $$"""
        {
          "games": [
            {
              "id": "the-game",
              "league": "{{league}}",
              "home": {{home}},
              "away": {{away}},
              "venue": {{Venue}},
              {{state}}
            }
          ]
        }
        """;

    private static async Task<GameDetails> DetailsAsync(string scenario, string league)
    {
        await using var server = new ScoreMapServer { Scenario = "details" };
        server.WriteScenario("details", scenario);
        return await DetailsAsync(server, "the-game", league);
    }

    /// <summary>The details of the shipped edge-cases scenario's game <paramref name="id"/>.</summary>
    private static async Task<GameDetails> EdgeCaseDetailsAsync(string id, string league)
    {
        await using var server = new ScoreMapServer { UseShippedScenarios = true };
        using var http = server.CreateClient();
        (await http.PutAsJsonAsync("/api/scenarios/running", new { name = "edge-cases" }, TestContext.Current.CancellationToken))
            .EnsureSuccessStatusCode();
        return await DetailsAsync(server, id, league);
    }

    private static async Task<GameDetails> DetailsAsync(ScoreMapServer server, string id, string league)
    {
        await using var viewer = await server.ConnectClientAsync();
        Assert.Contains(await viewer.NextSnapshotAsync(), game => game.Id == id);
        using var http = server.CreateClient();
        var details = await http.GetFromJsonAsync<GameDetails>(
            $"/api/game-details?id={id}&league={Uri.EscapeDataString(league)}", TestContext.Current.CancellationToken);
        Assert.NotNull(details);
        return details;
    }

    private static void HasNoSidesTabs(GameDetails details)
    {
        Assert.Empty(details.PeriodScores);
        Assert.Empty(details.Scoring);
        Assert.Empty(details.Drives);
    }

    private static void HasVideosAndBroadcasts(GameDetails details)
    {
        Assert.NotEmpty(details.Videos);
        Assert.All(details.Videos, video => Assert.StartsWith("https://www.espn.com/#", video.Url));
        Assert.Equal(details.Videos.Count, details.Videos.Select(video => video.Url).Distinct().Count());
        Assert.NotEmpty(details.Broadcasts);
    }

    [Fact]
    public async Task A_football_drive_lists_its_plays_adding_up_to_it_in_its_teams_players_and_in_order()
    {
        var details = await DetailsAsync(OneGame("NFL",
            """{ "name": "Kansas City Chiefs", "abbreviation": "KC", "score": 21 }""",
            """{ "name": "Buffalo Bills", "abbreviation": "BUF", "score": 10 }""",
            """ "startsIn": "-3h", "status": "live", "clock": "2:00", "period": 4 """), "NFL");

        Assert.NotEmpty(details.Drives);
        foreach (var drive in details.Drives)
        {
            Assert.Equal(drive.Plays, drive.PlayByPlay.Count);
            Assert.Equal(drive.Yards, drive.PlayByPlay.Sum(play => play.Yards));
            Assert.All(drive.PlayByPlay, play => Assert.Matches(@"^Q[1-4] \d{1,2}:\d\d$", play.When!));
            Assert.All(drive.PlayByPlay, play => Assert.Matches(@"^(1st|2nd|3rd|4th) & (\d+|Goal) at ", play.Down!));
            var last = drive.PlayByPlay[^1];
            Assert.Equal(drive.Scored, last.Scored);
            Assert.Equal(drive.Outcome is "Interception" or "Fumble", last.Turnover);
            if (drive.Outcome == "Touchdown")
                Assert.EndsWith("TOUCHDOWN.", last.Text);
        }
        var stats = details.Stats.Single(team => team.Team == details.Drives[0].Team);
        var quarterback = stats.Sections.Single(section => section.Name == "Passing").Players[0].Name;
        var shortName = $"{quarterback[0]}.{quarterback[(quarterback.IndexOf(' ') + 1)..]}";
        Assert.Contains(details.Drives.Where(drive => drive.Team == details.Drives[0].Team).SelectMany(drive => drive.PlayByPlay),
            play => play.Text.StartsWith(shortName, StringComparison.Ordinal));
    }

    [Fact]
    public async Task A_football_game_under_way_has_its_quarters_so_far_scoring_drives_stats_videos_and_networks()
    {
        var details = await DetailsAsync(OneGame("NFL",
            """{ "name": "Kansas City Chiefs", "abbreviation": "KC", "score": 21 }""",
            """{ "name": "Buffalo Bills", "abbreviation": "BUF", "score": 10 }""",
            """ "startsIn": "-1h40m", "status": "live", "clock": "8:12", "period": 3 """), "NFL");

        Assert.Equal(["Q1", "Q2", "Q3", "Q4"], details.PeriodScores.Select(period => period.Label));
        Assert.All(details.PeriodScores.Take(3), period => Assert.NotNull(period.Home));
        Assert.Equal((null, null), (details.PeriodScores[3].Home, details.PeriodScores[3].Away));
        Assert.Equal(("21", "10"), (details.HomeTotal, details.AwayTotal));
        Assert.NotEmpty(details.Scoring);
        Assert.All(details.Scoring, play => Assert.Contains(play.Team, new[] { "KC", "BUF" }));
        Assert.NotEmpty(details.Drives);
        Assert.All(details.Drives, drive => Assert.Contains(drive.Team, new[] { "KC", "BUF" }));
        Assert.Equal(["BUF", "KC"], details.Stats.Select(team => team.Team).Order());
        Assert.All(details.Stats, team => Assert.Contains(team.Sections, section => section.Name == "Passing"));
        HasVideosAndBroadcasts(details);
    }

    [Fact]
    public async Task A_scenario_game_s_videos_play_a_sample_stream_in_the_app()
    {
        var details = await DetailsAsync(OneGame("NFL",
            """{ "name": "Kansas City Chiefs", "abbreviation": "KC", "score": 21 }""",
            """{ "name": "Buffalo Bills", "abbreviation": "BUF", "score": 10 }""",
            """ "startsIn": "-1h40m", "status": "live", "clock": "8:12", "period": 3 """), "NFL");

        Assert.NotEmpty(details.Videos);
        Assert.All(details.Videos, video => Assert.Equal("hls", video.Playback?.Kind));
    }

    [Fact]
    public async Task A_scenario_advances_the_same_drive_as_its_football_clock_ticks()
    {
        await using var server = new ScoreMapServer { Scenario = "details" };
        server.WriteScenario("details", """
            {
              "games": [{
                "id": "the-game", "league": "NFL",
                "home": { "name": "Kansas City Chiefs", "abbreviation": "KC", "score": 0 },
                "away": { "name": "Buffalo Bills", "abbreviation": "BUF", "score": 0 },
                "venue": { "name": "Test Ground", "city": "Somewhere", "notInVenueList": true },
                "startsIn": "-1m", "status": "live", "clock": "14:50", "period": 1
              }],
              "timeline": { "length": "1h", "changes": [
                { "at": "1m", "game": "the-game", "clock": "14:30" },
                { "at": "2m", "game": "the-game", "clock": "0:00", "period": 2, "phase": "Break" },
                { "at": "3m", "game": "the-game", "clock": "14:50", "period": 3, "phase": "Playing" }
              ] }
            }
            """);
        await using var viewer = await server.ConnectClientAsync();
        await viewer.NextSnapshotAsync();
        using var http = server.CreateClient();
        var cancellationToken = TestContext.Current.CancellationToken;
        const string url = "/api/game-details?id=the-game&league=NFL";

        // The drive under way is the last listed.
        async Task<(GameDrive Drive, int Count)> LastDrive()
        {
            var drives = (await http.GetFromJsonAsync<GameDetails>(url, cancellationToken))!.Drives;
            return (drives[^1], drives.Count);
        }

        var before = await LastDrive();
        server.Clock.Advance(TimeSpan.FromMinutes(1));
        var after = await LastDrive();
        Assert.Equal((before.Count, before.Drive.Start, before.Drive.Team), (after.Count, after.Drive.Start, after.Drive.Team));
        Assert.Equal((1, 2), (before.Drive.Plays, after.Drive.Plays));
        Assert.NotEqual(before.Drive.End, after.Drive.End);

        server.Clock.Advance(TimeSpan.FromMinutes(1));
        var half = await LastDrive();
        Assert.NotNull(half.Drive.Outcome);
        server.Clock.Advance(TimeSpan.FromMinutes(1));
        var next = await LastDrive();
        Assert.Equal(half.Count + 1, next.Count);
        Assert.NotEqual(half.Drive.Team, next.Drive.Team);
        Assert.Equal(1, next.Drive.Plays);
    }

    [Fact]
    public async Task A_live_scenario_football_game_always_has_a_drive_under_way()
    {
        // A play every 25 seconds of game clock: one change a play through the first half, 5 seconds into each,
        // up to the half's last play, which ends the drive under way.
        var changes = Enumerable.Range(0, 71).Select(play =>
        {
            var left = 900 - play % 36 * 25 - 5;
            return $$"""{ "at": "{{play + 1}}m", "game": "the-game", "clock": "{{left / 60}}:{{left % 60:00}}", "period": {{1 + play / 36}} }""";
        });
        await using var server = new ScoreMapServer { Scenario = "details" };
        server.WriteScenario("details", $$"""
            {
              "games": [{
                "id": "the-game", "league": "NFL",
                "home": { "name": "Kansas City Chiefs", "abbreviation": "KC", "score": 0 },
                "away": { "name": "Buffalo Bills", "abbreviation": "BUF", "score": 0 },
                "venue": { "name": "Test Ground", "city": "Somewhere", "notInVenueList": true },
                "startsIn": "-1m", "status": "live", "clock": "15:00", "period": 1
              }],
              "timeline": { "length": "2h", "changes": [{{string.Join(",", changes)}}] }
            }
            """);
        await using var viewer = await server.ConnectClientAsync();
        await viewer.NextSnapshotAsync();
        using var http = server.CreateClient();
        var cancellationToken = TestContext.Current.CancellationToken;

        var ended = new List<string>();
        for (var play = 0; play < 71; play++)
        {
            server.Clock.Advance(TimeSpan.FromMinutes(1));
            var drives = (await http.GetFromJsonAsync<GameDetails>("/api/game-details?id=the-game&league=NFL", cancellationToken))!.Drives;
            if (drives[^1].Outcome is { } outcome)
                ended.Add($"play {play + 1}: {outcome}");
        }

        Assert.Empty(ended);
    }

    [Fact]
    public async Task A_basketball_game_has_its_line_score_scoring_and_box_score_but_no_drives()
    {
        var details = await DetailsAsync(OneGame("NBA",
            """{ "name": "Golden State Warriors", "abbreviation": "GS", "score": 58 }""",
            """{ "name": "Los Angeles Lakers", "abbreviation": "LAL", "score": 61 }""",
            """ "startsIn": "-1h", "status": "live", "clock": "1:12", "period": 2 """), "NBA");

        Assert.Equal(["Q1", "Q2", "Q3", "Q4"], details.PeriodScores.Select(period => period.Label));
        Assert.NotEmpty(details.Scoring);
        Assert.Empty(details.Drives);
        Assert.All(details.Stats, team => Assert.Equal(["Starters", "Bench"], team.Sections.Select(section => section.Name)));
        HasVideosAndBroadcasts(details);
    }

    [Fact]
    public async Task A_soccer_match_has_a_play_for_each_goal_and_players_stats_but_no_line_score_or_drives()
    {
        var details = await DetailsAsync(OneGame("Premier League",
            """{ "name": "Arsenal", "abbreviation": "ARS", "score": 2 }""",
            """{ "name": "Chelsea", "abbreviation": "CHE", "score": 1 }""",
            """ "startsIn": "-1h20m", "status": "live", "clock": "67'", "period": 2 """), "Premier League");

        Assert.Empty(details.PeriodScores);
        Assert.Equal(["ARS", "ARS", "CHE"], details.Scoring.Select(play => play.Team).Order());
        Assert.Equal((2, 1), (details.Scoring[^1].HomeScore, details.Scoring[^1].AwayScore));
        Assert.Empty(details.Drives);
        Assert.Equal(2, details.Stats.Count);
        HasVideosAndBroadcasts(details);
    }

    [Fact]
    public async Task A_basketball_game_has_leaders_from_its_box_score_and_its_plays_ending_at_its_score()
    {
        var details = await DetailsAsync(OneGame("NBA",
            """{ "name": "Golden State Warriors", "abbreviation": "GS", "score": 58 }""",
            """{ "name": "Los Angeles Lakers", "abbreviation": "LAL", "score": 61 }""",
            """ "startsIn": "-1h", "status": "live", "clock": "1:12", "period": 2 """), "NBA");

        var points = details.Leaders.Single(category => category.Name == "Points");
        var most = details.Stats.Single(team => team.Team == "LAL").Sections.SelectMany(section => section.Players)
            .Max(player => int.Parse(player.Values[1], System.Globalization.CultureInfo.InvariantCulture));
        Assert.Equal(most.ToString(System.Globalization.CultureInfo.InvariantCulture), points.Away!.Value);
        Assert.Matches(@"^[A-Z]\. ", points.Away.Name);
        Assert.Equal(["1st", "2nd"], details.PlayGroups.Select(group => group.Label));
        var last = details.PlayGroups[^1].Plays[^1];
        Assert.True(last.AwayScore <= 61 && last.HomeScore <= 58);
        Assert.Equal((61, 58), (details.PlayGroups.SelectMany(group => group.Plays).Max(play => play.AwayScore),
            details.PlayGroups.SelectMany(group => group.Plays).Max(play => play.HomeScore)));
        Assert.Contains(details.TeamStats, stat => stat.Label == "Field Goal %");
    }

    [Fact]
    public async Task A_hockey_game_has_its_goal_and_assist_leaders_goalies_and_scorers_and_marks_its_shots_and_penalties()
    {
        var details = await DetailsAsync(OneGame("NHL",
            """{ "name": "Boston Bruins", "abbreviation": "BOS", "score": 3 }""",
            """{ "name": "Detroit Red Wings", "abbreviation": "DET", "score": 2 }""",
            """ "startsIn": "-2h", "status": "final", "period": 3 """), "NHL");

        Assert.Equal(["Goals", "Assists"], details.Leaders.Select(category => category.Name));
        Assert.Equal(["DET", "BOS"], details.Goalies.Select(goalie => goalie.Team));
        Assert.All(details.Scoring, play => Assert.StartsWith($"{play.Scorer!.Name} Goal ({play.Scorer.SeasonGoals}) ", play.Text));
        Assert.Equal(["Forwards", "Defense", "Goalies"], details.Stats[0].Sections.Select(section => section.Name));
        var plays = details.PlayGroups.SelectMany(group => group.Plays).ToList();
        Assert.Equal(5, plays.Count(play => play.Scoring));
        Assert.All(plays.Where(play => play.Scoring), play => Assert.Equal("Shot", play.Kind));
        Assert.Equal(["1st", "2nd", "3rd"], details.PlayGroups.Select(group => group.Label));
    }

    [Fact]
    public async Task A_baseball_game_has_its_half_innings_so_far_with_whos_pitching()
    {
        var details = await DetailsAsync(OneGame("MLB",
            """{ "name": "New York Yankees", "abbreviation": "NYY", "score": 3 }""",
            """{ "name": "Boston Red Sox", "abbreviation": "BOS", "score": 2 }""",
            """ "startsIn": "-1h", "status": "live", "period": 4, "phase": "InningTop" """), "MLB");

        Assert.Equal(["Top 1st", "Bottom 1st", "Top 2nd", "Bottom 2nd", "Top 3rd", "Bottom 3rd", "Top 4th"],
            details.PlayGroups.Select(group => group.Label));
        Assert.All(details.PlayGroups, group => Assert.EndsWith(group.Label.StartsWith("Top", StringComparison.Ordinal) ? "NYY" : "BOS", group.Note));
        var plays = details.PlayGroups.SelectMany(group => group.Plays).ToList();
        Assert.Equal((2, 3), (plays.Max(play => play.AwayScore), plays.Max(play => play.HomeScore)));
        Assert.Equal(["Hitting", "Pitching"], details.Stats[0].Sections.Select(section => section.Name));
    }

    [Fact]
    public async Task A_soccer_match_has_commentary_with_its_goals_and_shares_of_possession()
    {
        var details = await DetailsAsync(OneGame("Premier League",
            """{ "name": "Arsenal", "abbreviation": "ARS", "score": 2 }""",
            """{ "name": "Chelsea", "abbreviation": "CHE", "score": 1 }""",
            """ "startsIn": "-1h20m", "status": "live", "clock": "67'", "period": 2 """), "Premier League");

        Assert.Equal(3, details.Commentary.Count(line => line.Kind == "Goal"));
        Assert.Contains("Arsenal 2, Chelsea 1", details.Commentary.Last(line => line.Kind == "Goal").Text, StringComparison.Ordinal);
        Assert.Contains(details.Commentary, line => line.Text == "Second Half begins.");
        var possession = details.TeamStats.Single(stat => stat.Label == "Possession");
        Assert.Equal(100, int.Parse(possession.Away!.TrimEnd('%'), System.Globalization.CultureInfo.InvariantCulture)
            + int.Parse(possession.Home!.TrimEnd('%'), System.Globalization.CultureInfo.InvariantCulture));
        Assert.Equal(["Goalkeepers", "Outfield Players"], details.Stats[0].Sections.Select(section => section.Name));
    }

    [Fact]
    public async Task A_rugby_match_has_its_lineups_its_players_stats_and_the_table()
    {
        var details = await DetailsAsync(OneGame("Six Nations",
            """{ "name": "Ireland", "abbreviation": "IRE", "score": 17 }""",
            """{ "name": "France", "abbreviation": "FRA", "score": 12 }""",
            """ "startsIn": "-1h", "status": "live", "clock": "52'", "period": 2 """), "Six Nations");

        var france = details.Lineups.Single(lineup => lineup.Team == "FRA");
        Assert.Equal(23, france.Players.Count);
        Assert.Equal(15, france.Players.Count(player => player.Starter));
        Assert.Equal(france.Players.Select(player => player.Name), details.Stats.Single(team => team.Team == "FRA").Sections[0].Players.Select(player => player.Name));
        var table = Assert.Single(details.Standings);
        Assert.Equal(6, table.Rows.Count);
        Assert.All(table.Rows, row => Assert.Equal(
            4 * int.Parse(row.Values[1], System.Globalization.CultureInfo.InvariantCulture) + 2 * int.Parse(row.Values[2], System.Globalization.CultureInfo.InvariantCulture)
                + int.Parse(row.Values[5], System.Globalization.CultureInfo.InvariantCulture),
            int.Parse(row.Values[6], System.Globalization.CultureInfo.InvariantCulture)));
        Assert.All(details.TeamStats, stat => Assert.NotNull(stat.Group));
    }

    [Fact]
    public async Task An_upcoming_rugby_event_has_its_lineups_table_and_predictor_before_kickoff_and_gains_play_stats_after()
    {
        await using var server = new ScoreMapServer { Scenario = "details" };
        server.WriteScenario("details", """
            {
              "games": [
                {
                  "id": "the-game",
                  "league": "Six Nations",
                  "home": { "name": "Ireland", "abbreviation": "IRE" },
                  "away": { "name": "France", "abbreviation": "FRA" },
                  "venue": { "name": "Test Ground", "city": "Somewhere", "notInVenueList": true },
                  "startsIn": "1m", "status": "upcoming"
                }
              ],
              "timeline": {
                "length": "1h",
                "changes": [
                  { "at": "1m", "game": "the-game", "status": "live", "score": { "home": 7, "away": 3 }, "clock": "18'", "period": 1 }
                ]
              }
            }
            """);
        await using var viewer = await server.ConnectClientAsync();
        Assert.Contains(await viewer.NextSnapshotAsync(), game => game.Id == "the-game");
        using var http = server.CreateClient();
        var cancellationToken = TestContext.Current.CancellationToken;
        const string url = "/api/game-details?id=the-game&league=Six%20Nations";

        var before = (await http.GetFromJsonAsync<GameDetails>(url, cancellationToken))!;

        Assert.Equal(["FRA", "IRE"], before.Lineups.Select(lineup => lineup.Team));
        Assert.Equal([GameDetailTab.Summary, GameDetailTab.Lineups, GameDetailTab.Table, GameDetailTab.Watch], before.Tabs);
        Assert.Null(before.Regulation);
        Assert.All(before.Lineups, lineup =>
        {
            Assert.Equal(23, lineup.Players.Count);
            Assert.Equal(15, lineup.Players.Count(player => player.Starter));
            Assert.All(lineup.Players, player => Assert.False(string.IsNullOrWhiteSpace(player.Name)));
        });
        var tableBefore = Assert.Single(before.Standings);
        Assert.Equal(6, tableBefore.Rows.Count);
        Assert.NotNull(before.Predictor);
        Assert.Equal(100, before.Predictor.Away + before.Predictor.Home, 1);
        HasVideosAndBroadcasts(before);
        Assert.Empty(before.Stats);
        Assert.Empty(before.Scoring);
        Assert.Empty(before.TeamStats);
        Assert.Empty(before.PlayGroups);

        server.Clock.Advance(TimeSpan.FromMinutes(1));
        var after = (await http.GetFromJsonAsync<GameDetails>(url, cancellationToken))!;

        Assert.Equal(before.Lineups.Select(lineup => lineup.Team), after.Lineups.Select(lineup => lineup.Team));
        foreach (var (pre, post) in before.Lineups.Zip(after.Lineups))
            Assert.Equal(pre.Players, post.Players);
        var tableAfter = Assert.Single(after.Standings);
        Assert.Equal(tableBefore.Title, tableAfter.Title);
        Assert.Equal(tableBefore.Columns, tableAfter.Columns);
        Assert.Equal(tableBefore.Rows.Select(row => row.Team), tableAfter.Rows.Select(row => row.Team));
        Assert.Equal(["FRA", "IRE"], after.Stats.Select(team => team.Team).Order());
        foreach (var lineup in after.Lineups)
            Assert.Equal(lineup.Players.Select(player => player.Name),
                after.Stats.Single(team => team.Team == lineup.Team).Sections[0].Players.Select(player => player.Name));
        Assert.NotEmpty(after.Scoring);
        Assert.NotEmpty(after.TeamStats);
        Assert.Null(after.Predictor);
        Assert.Equal([GameDetailTab.Summary, GameDetailTab.MatchStats, GameDetailTab.PlayerStats, GameDetailTab.Lineups, GameDetailTab.Table, GameDetailTab.Watch], after.Tabs);
        Assert.Null(after.Regulation);
    }

    [Fact]
    public async Task A_game_not_yet_started_has_each_sides_chance_of_winning_summing_to_a_hundred()
    {
        var details = await DetailsAsync(OneGame("NFL",
            """{ "name": "Kansas City Chiefs", "abbreviation": "KC" }""",
            """{ "name": "Buffalo Bills", "abbreviation": "BUF" }""",
            """ "startsIn": "2h", "status": "upcoming" """), "NFL");

        Assert.NotNull(details.Predictor);
        Assert.Equal(100, details.Predictor.Away + details.Predictor.Home, 1);
        Assert.Empty(details.Leaders);
        Assert.Empty(details.Lineups);
        Assert.Empty(details.Standings);
    }

    [Fact]
    public async Task A_tennis_match_has_each_players_serve_stats_and_no_scoring_tabs()
    {
        var details = await DetailsAsync("""
            {
              "games": [ { "id": "the-game", "league": "ATP",
                           "home": { "name": "Jannik Sinner", "abbreviation": "J. Sinner", "score": 1 },
                           "away": { "name": "Carlos Alcaraz", "abbreviation": "C. Alcaraz", "score": 0 },
                           "venue": { "name": "Centre Court", "city": "Somewhere", "notInVenueList": true },
                           "startsIn": "-1h", "status": "live", "period": 2 } ]
            }
            """, "ATP");

        HasNoSidesTabs(details);
        Assert.Equal(["Carlos Alcaraz", "Jannik Sinner"],
            details.Stats.Select(team => Assert.Single(Assert.Single(team.Sections).Players).Name).Order());
        HasVideosAndBroadcasts(details);
    }

    [Fact]
    public async Task A_golf_tournament_has_its_leaders_rounds_so_far()
    {
        var details = await EdgeCaseDetailsAsync("edge-golf-final-round", "PGA Tour");

        HasNoSidesTabs(details);
        var rounds = Assert.Single(Assert.Single(details.Stats).Sections);
        Assert.Equal(["R1", "R2", "R3", "R4", "TOT"], rounds.Columns);
        Assert.Equal("Scottie Scheffler", rounds.Players[0].Name);
        Assert.Equal(10, rounds.Players.Count);
        HasVideosAndBroadcasts(details);
    }

    [Fact]
    public async Task A_race_has_the_front_of_its_running_order()
    {
        var details = await EdgeCaseDetailsAsync("edge-f1-under-way", "Formula 1");

        HasNoSidesTabs(details);
        var order = Assert.Single(Assert.Single(details.Stats).Sections);
        Assert.Equal(["LAPS", "LED", "PITS"], order.Columns);
        Assert.Equal(["Charles Leclerc", "42"], [order.Players[0].Name, order.Players[0].Values[0]]);
        HasVideosAndBroadcasts(details);
    }

    [Fact]
    public async Task A_fight_card_has_the_stats_of_each_bout_fought_so_far()
    {
        var details = await EdgeCaseDetailsAsync("edge-ufc-under-way", "UFC");

        HasNoSidesTabs(details);
        var bouts = Assert.Single(details.Stats).Sections;
        Assert.Equal(7, bouts.Count);
        Assert.Equal("Jon Jones vs. Stipe Miocic", bouts[^1].Name);
        Assert.All(bouts, bout => Assert.Equal(2, bout.Players.Count));
        HasVideosAndBroadcasts(details);
    }

    [Fact]
    public async Task A_game_has_the_same_details_each_time_and_they_grow_as_it_goes_on()
    {
        await using var server = new ScoreMapServer { Scenario = "details" };
        server.WriteScenario("details", """
            {
              "games": [
                {
                  "id": "the-game",
                  "league": "NFL",
                  "home": { "name": "Kansas City Chiefs", "abbreviation": "KC", "score": 14 },
                  "away": { "name": "Buffalo Bills", "abbreviation": "BUF", "score": 7 },
                  "venue": { "name": "Test Ground", "city": "Somewhere", "notInVenueList": true },
                  "startsIn": "-1h", "status": "live", "clock": "9:30", "period": 2
                }
              ],
              "timeline": {
                "length": "1h",
                "changes": [
                  { "at": "1m", "game": "the-game", "score": { "home": 21 }, "period": 3, "clock": "11:00" },
                  { "at": "2m", "game": "the-game", "score": { "away": 17 }, "status": "final" }
                ]
              }
            }
            """);
        await using var viewer = await server.ConnectClientAsync();
        await viewer.NextSnapshotAsync();
        using var http = server.CreateClient();
        var cancellationToken = TestContext.Current.CancellationToken;
        const string url = "/api/game-details?id=the-game&league=NFL";

        Assert.Equal(await http.GetStringAsync(url, cancellationToken), await http.GetStringAsync(url, cancellationToken));
        var seen = new List<GameDetails>();
        foreach (var _ in new[] { "Q2", "Q3", "Final" })
        {
            seen.Add((await http.GetFromJsonAsync<GameDetails>(url, cancellationToken))!);
            server.Clock.Advance(TimeSpan.FromMinutes(1));
        }

        Assert.Equal([2, 3, 4], seen.Select(details => details.PeriodScores.Count(period => period.Home is not null)));
        Assert.Equal(["14", "21", "21"], seen.Select(details => details.HomeTotal));
        foreach (var (before, after) in seen.Zip(seen.Skip(1)))
        {
            Assert.True(after.Scoring.Count > before.Scoring.Count);
            Assert.True(after.Drives.Count > before.Drives.Count);
            Assert.True(after.Videos.Count >= before.Videos.Count);
        }
        Assert.All(seen[^1].Drives, drive => Assert.NotNull(drive.Outcome));
    }

    [Theory]
    [InlineData("worldwide")]
    [InlineData("edge-cases")]
    [InlineData("crowded")]
    public async Task No_shipped_scenario_game_has_a_number_below_zero_or_drives_outside_football(string scenario)
    {
        await using var server = new ScoreMapServer { UseShippedScenarios = true };
        using var http = server.CreateClient();
        var cancellationToken = TestContext.Current.CancellationToken;
        (await http.PutAsJsonAsync("/api/scenarios/running", new { name = scenario }, cancellationToken)).EnsureSuccessStatusCode();
        await using var viewer = await server.ConnectClientAsync();
        var games = await viewer.NextSnapshotAsync();
        Assert.NotEmpty(games);

        foreach (var game in games)
        {
            var details = (await http.GetFromJsonAsync<GameDetails>(
                $"/api/game-details?id={game.Id}&league={Uri.EscapeDataString(game.League)}", cancellationToken))!;
            // Hockey's plus-minus is the one stat that goes below zero.
            var numbers = details.PeriodScores.SelectMany(period => new[] { period.Home, period.Away })
                .Concat(details.Stats.SelectMany(team => team.Sections).SelectMany(section => section.Players
                    .SelectMany(player => player.Values.Where((_, column) => section.Columns[column] != "+/-"))))
                .Concat(details.TeamStats.SelectMany(stat => new[] { stat.Away, stat.Home }))
                .OfType<string>();
            Assert.All(numbers, value => Assert.DoesNotMatch(@"(^|[^\d])-\d", value));
            Assert.All(details.Scoring, play => Assert.True(play.HomeScore is null or >= 0 && play.AwayScore is null or >= 0));
            Assert.All(details.PlayGroups.SelectMany(group => group.Plays),
                play => Assert.True(play.HomeScore is null or >= 0 && play.AwayScore is null or >= 0));
            Assert.All(details.Drives, drive => Assert.True(drive is { Plays: > 0, Yards: >= 0 }));
            Assert.All(details.Videos, video => Assert.True(video.Duration > 0));
            if (game.Sport != "Football")
                Assert.Empty(details.Drives);
            Assert.All(details.Stats.SelectMany(team => team.Sections),
                section => Assert.All(section.Players, player => Assert.Equal(section.Columns.Count, player.Values.Count)));
        }
    }

    [Theory]
    [InlineData("worldwide")]
    [InlineData("crowded")]
    public async Task A_shipped_scenario_games_score_by_period_adds_up_to_its_score_and_its_plays_scores_never_go_down(string scenario)
    {
        await using var server = new ScoreMapServer { UseShippedScenarios = true };
        using var http = server.CreateClient();
        var cancellationToken = TestContext.Current.CancellationToken;
        (await http.PutAsJsonAsync("/api/scenarios/running", new { name = scenario }, cancellationToken)).EnsureSuccessStatusCode();
        await using var viewer = await server.ConnectClientAsync();
        var games = await viewer.NextSnapshotAsync();

        foreach (var game in games.Where(game => game.Sport is "Football" or "Basketball" or "Hockey" or "Baseball"))
        {
            var details = (await http.GetFromJsonAsync<GameDetails>(
                $"/api/game-details?id={game.Id}&league={Uri.EscapeDataString(game.League)}", cancellationToken))!;
            if (details.HomeTotal is null)
                continue;
            static int Sum(IEnumerable<string?> points) => points.OfType<string>().Sum(int.Parse);
            Assert.Equal(int.Parse(details.HomeTotal), Sum(details.PeriodScores.Select(period => period.Home)));
            Assert.Equal(int.Parse(details.AwayTotal!), Sum(details.PeriodScores.Select(period => period.Away)));
            var plays = details.PlayGroups.SelectMany(group => group.Plays).ToList();
            Assert.All(plays.Zip(plays.Skip(1)), pair => Assert.True(
                pair.Second.HomeScore >= pair.First.HomeScore && pair.Second.AwayScore >= pair.First.AwayScore,
                $"{game.Id}: {pair.First.AwayScore}-{pair.First.HomeScore} then {pair.Second.AwayScore}-{pair.Second.HomeScore}"));
        }
    }

    [Fact]
    public async Task A_demo_game_has_made_up_details_on_the_live_site_and_only_a_demo_asks_for_them()
    {
        await using var server = new ScoreMapServer { Environment = "Production" };
        server.WriteScenario(DemoBoard.Scenario, OneGame("NFL",
            """{ "name": "Kansas City Chiefs", "abbreviation": "KC", "score": 21 }""",
            """{ "name": "Buffalo Bills", "abbreviation": "BUF", "score": 10 }""",
            """ "startsIn": "-1h40m", "status": "live", "clock": "8:12", "period": 3 """));
        server.Feed.SetScoreboard(Nfl, LiveGame(server.Clock, "real-game"));
        await using var demo = await server.ConnectClientAsync(demo: true);
        Assert.Equal("the-game", Assert.Single(await demo.NextSnapshotAsync()).Id);
        await using var real = await server.ConnectClientAsync();
        Assert.Equal("real-game", Assert.Single(await real.NextSnapshotAsync()).Id);
        using var http = server.CreateClient();
        var cancellationToken = TestContext.Current.CancellationToken;

        var details = await http.GetFromJsonAsync<GameDetails>("/api/game-details?id=the-game&league=NFL&demo=true", cancellationToken);

        Assert.NotNull(details);
        Assert.NotEmpty(details.Drives);
        Assert.Equal(HttpStatusCode.NotFound, (await http.GetAsync("/api/game-details?id=the-game&league=NFL", cancellationToken)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await http.GetAsync("/api/game-details?id=real-game&league=NFL&demo=true", cancellationToken)).StatusCode);
    }

    /// <summary>The facts the browser sends for a tour game, with display text supplied to test that it has no effect.</summary>
    private static object TourGame(string id, string league, int period = 2, string phase = "Playing", string? clock = null,
        int? footballPlays = null) => new
    {
        id,
        league,
        status = "Live",
        contest = new
        {
            kind = "sides",
            home = new { abbreviation = "NYG", fullName = "New York Giants", logoUrl = (string?)null, score = "99" },
            away = new { abbreviation = "DAL", fullName = "Dallas Cowboys", logoUrl = (string?)null, score = "77" },
        },
        clock,
        period,
        phase,
        footballPlays,
        homeScore = 17,
        awayScore = 10,
    };

    [Fact]
    public async Task The_tour_football_drive_advances_when_the_browser_sends_another_play()
    {
        await using var server = new ScoreMapServer { Environment = "Production" };
        using var http = server.CreateClient();
        var cancellationToken = TestContext.Current.CancellationToken;
        // The drive under way, the last listed, and how many drives there are.
        async Task<(GameDrive Drive, int Count)> LastDrive(int footballPlays)
        {
            using var response = await http.PostAsJsonAsync("/api/tour-game-details",
                TourGame("tour-nfl-pit", "NFL", period: 3, footballPlays: footballPlays), cancellationToken);
            response.EnsureSuccessStatusCode();
            var drives = (await response.Content.ReadFromJsonAsync<GameDetails>(cancellationToken))!.Drives;
            return (drives[^1], drives.Count);
        }

        var lasts = new List<(GameDrive Drive, int Count)>();
        // If the first drive ends, the first two plays of the new drive always move the ball.
        for (var plays = 0; plays < 4; plays++)
            lasts.Add(await LastDrive(plays));

        Assert.Contains(lasts.Zip(lasts.Skip(1)), pair => pair.First.Count == pair.Second.Count
            && pair.First.Drive.End != pair.Second.Drive.End && pair.First.Drive.Plays + 1 == pair.Second.Drive.Plays);
    }

    [Fact]
    public async Task The_tour_football_play_count_advances_across_quarter_and_halftime_boundaries_without_a_clock()
    {
        await using var server = new ScoreMapServer { Environment = "Production" };
        using var http = server.CreateClient();
        var cancellationToken = TestContext.Current.CancellationToken;
        async Task<IReadOnlyList<GameDrive>> Drives(int period, int footballPlays)
        {
            using var response = await http.PostAsJsonAsync("/api/tour-game-details",
                TourGame("tour-nfl-pit", "NFL", period: period, footballPlays: footballPlays), cancellationToken);
            response.EnsureSuccessStatusCode();
            return (await response.Content.ReadFromJsonAsync<GameDetails>(cancellationToken))!.Drives;
        }

        // Without a live clock, play starts midway through the period (7:30 left = 18 plays of 25 s).
        var q3End = await Drives(period: 3, footballPlays: 17);
        var q4Start = await Drives(period: 3, footballPlays: 18);
        Assert.Equal("Q3 0:25", q3End[^1].PlayByPlay[^1].When);
        Assert.Equal("Q4 15:00", q4Start[^1].PlayByPlay[^1].When);
        Assert.Null(q4Start[^1].Outcome);

        var q2End = await Drives(period: 2, footballPlays: 17);
        var q3Start = await Drives(period: 2, footballPlays: 18);
        Assert.Equal("Q2 0:25", q2End[^1].PlayByPlay[^1].When);
        Assert.Equal("End of Half", q3Start[^2].Outcome);
        Assert.Equal("Q3 15:00", q3Start[^1].PlayByPlay[^1].When);
        Assert.NotEqual(q2End[^1].Team, q3Start[^1].Team);
    }

    [Fact]
    public async Task A_tour_game_sent_by_the_browser_gets_made_up_details_on_the_live_site()
    {
        await using var server = new ScoreMapServer { Environment = "Production" };
        using var http = server.CreateClient();
        var cancellationToken = TestContext.Current.CancellationToken;

        var response = await http.PostAsJsonAsync("/api/tour-game-details", TourGame("tour-nfl-nyg", "NFL"), cancellationToken);

        response.EnsureSuccessStatusCode();
        var details = await response.Content.ReadFromJsonAsync<GameDetails>(cancellationToken);
        Assert.NotNull(details);
        Assert.Equal(2, details.PeriodScores.Count(period => period.Home is not null));
        Assert.Equal(("17", "10"), (details.HomeTotal, details.AwayTotal));
        Assert.NotEmpty(details.Drives);
        Assert.Equal(["DAL", "NYG"], details.Stats.Select(team => team.Team).Order());
        HasVideosAndBroadcasts(details);
        Assert.All(details.Videos, video => Assert.Null(video.Playback));
        var again = await http.PostAsJsonAsync("/api/tour-game-details", TourGame("tour-nfl-nyg", "NFL"), cancellationToken);
        Assert.Equal(await response.Content.ReadAsStringAsync(cancellationToken), await again.Content.ReadAsStringAsync(cancellationToken));
    }

    [Theory]
    [InlineData("401761625", "NFL")]
    [InlineData("tour-nfl-nyg", "Arena Football")]
    public async Task Only_a_tour_game_in_a_known_league_gets_made_up_details(string id, string league)
    {
        await using var server = new ScoreMapServer { Environment = "Production" };
        using var http = server.CreateClient();

        var response = await http.PostAsJsonAsync("/api/tour-game-details", TourGame(id, league), TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    [Theory]
    [InlineData("InningTop", "Bot 9th", false)]
    [InlineData("InningBottom", "Top 1st", true)]
    public async Task A_tour_games_details_follow_its_period_phase_and_numeric_scores(string phase, string clock, bool homeHasBatted)
    {
        await using var server = new ScoreMapServer { Environment = "Production" };
        using var http = server.CreateClient();
        var cancellationToken = TestContext.Current.CancellationToken;

        var response = await http.PostAsJsonAsync("/api/tour-game-details",
            TourGame("tour-mlb-game", "MLB", period: 6, phase: phase, clock: clock), cancellationToken);

        response.EnsureSuccessStatusCode();
        var details = await response.Content.ReadFromJsonAsync<GameDetails>(cancellationToken);
        Assert.NotNull(details);
        Assert.Equal(6, details.PeriodScores.Count(period => period.Away is not null));
        Assert.Equal(homeHasBatted, details.PeriodScores[5].Home is not null);
        Assert.Equal(("17", "10"), (details.HomeTotal, details.AwayTotal));
        Assert.Equal((17, 10), (details.Scoring[^1].HomeScore, details.Scoring[^1].AwayScore));
    }

    [Theory]
    [InlineData("NFL", "live", 4, new[] { "Gamecast", "Box Score", "Play-by-Play", "Team Stats", "Watch" })]
    [InlineData("NFL", "final", 4, new[] { "Gamecast", "Box Score", "Play-by-Play", "Team Stats", "Watch" })]
    [InlineData("NFL", "upcoming", 4, new[] { "Gamecast", "Watch" })]
    [InlineData("NBA", "live", 4, new[] { "Gamecast", "Box Score", "Play-by-Play", "Team Stats", "Watch" })]
    [InlineData("NBA", "upcoming", 4, new[] { "Gamecast", "Watch" })]
    [InlineData("NCAA Men's Basketball", "live", 2, new[] { "Gamecast", "Box Score", "Play-by-Play", "Team Stats", "Watch" })]
    [InlineData("NHL", "live", 3, new[] { "Gamecast", "Box Score", "Play-by-Play", "Team Stats", "Watch" })]
    [InlineData("NHL", "upcoming", 3, new[] { "Gamecast", "Watch" })]
    [InlineData("MLB", "live", 9, new[] { "Gamecast", "Box Score", "Play-by-Play", "Watch" })]
    [InlineData("MLB", "upcoming", 9, new[] { "Gamecast", "Watch" })]
    [InlineData("NCAA Softball", "live", 7, new[] { "Gamecast", "Box Score", "Play-by-Play", "Watch" })]
    [InlineData("Premier League", "live", null, new[] { "Gamecast", "Team Stats", "Player Stats", "Commentary", "Watch" })]
    [InlineData("Premier League", "upcoming", null, new[] { "Gamecast", "Watch" })]
    [InlineData("Six Nations", "live", null, new[] { "Summary", "Match Stats", "Player Stats", "Lineups", "Table", "Watch" })]
    [InlineData("Six Nations", "upcoming", null, new[] { "Summary", "Lineups", "Table", "Watch" })]
    [InlineData("IPL", "live", null, new[] { "Scoring", "Stats", "Watch" })]
    [InlineData("IPL", "upcoming", null, new[] { "Scoring", "Stats", "Watch" })]
    public async Task Each_two_sided_scenario_event_carries_its_sports_tabs_and_regulation(
        string league, string status, int? regulation, string[] expectedTabs)
    {
        var state = status == "upcoming"
            ? """ "startsIn": "2h", "status": "upcoming" """
            : $$""" "startsIn": "-1h", "status": "{{status}}", "period": 2 """;
        var home = status == "upcoming"
            ? """{ "name": "Home Team", "abbreviation": "HOM" }"""
            : """{ "name": "Home Team", "abbreviation": "HOM", "score": 3 }""";
        var away = status == "upcoming"
            ? """{ "name": "Away Team", "abbreviation": "AWY" }"""
            : """{ "name": "Away Team", "abbreviation": "AWY", "score": 2 }""";

        var details = await DetailsAsync(OneGame(league, home, away, state), league);

        Assert.Equal(expectedTabs, details.Tabs.Select(tab => tab.Label));
        Assert.Equal(regulation, details.Regulation);
    }

    [Fact]
    public async Task Tennis_and_field_and_fight_card_scenario_events_carry_scoremaps_own_tabs()
    {
        var liveTennis = await DetailsAsync("""
            {
              "games": [{
                "id": "the-game", "league": "ATP",
                "home": { "name": "Jannik Sinner", "abbreviation": "J. Sinner" },
                "away": { "name": "Carlos Alcaraz", "abbreviation": "C. Alcaraz" },
                "venue": { "name": "Centre Court", "city": "Somewhere", "notInVenueList": true },
                "startsIn": "-1h", "status": "live", "sets": [{ "home": 6, "away": 4, "homeWon": true }, { "home": 3, "away": 2 }]
              }]
            }
            """, "ATP");
        var upcomingTennis = await DetailsAsync(OneGame("ATP",
            """{ "name": "Jannik Sinner", "abbreviation": "J. Sinner" }""",
            """{ "name": "Carlos Alcaraz", "abbreviation": "C. Alcaraz" }""",
            """ "startsIn": "2h", "status": "upcoming" """), "ATP");
        var golf = await EdgeCaseDetailsAsync("edge-golf-final-round", "PGA Tour");
        var race = await EdgeCaseDetailsAsync("edge-f1-under-way", "Formula 1");
        var fightCard = await EdgeCaseDetailsAsync("edge-ufc-under-way", "UFC");

        Assert.Equal([GameDetailTab.Score, GameDetailTab.Stats, GameDetailTab.Watch], liveTennis.Tabs);
        Assert.Equal([GameDetailTab.Stats, GameDetailTab.Watch], upcomingTennis.Tabs);
        Assert.Equal([GameDetailTab.Stats, GameDetailTab.Watch], golf.Tabs);
        Assert.Equal([GameDetailTab.Stats, GameDetailTab.Watch], race.Tabs);
        Assert.Equal([GameDetailTab.Stats, GameDetailTab.Watch], fightCard.Tabs);
        Assert.All(new[] { liveTennis, upcomingTennis, golf, race, fightCard }, details => Assert.Null(details.Regulation));
    }
}
