using System.Net.Http.Json;
using Microsoft.Extensions.Time.Testing;
using ScoreMap.Server.GameFeed;
using ScoreMap.Server.Games;
using ScoreMap.Server.Tests.Support;

namespace ScoreMap.Server.Tests.GameFeed;

/// <summary>The event panel's tabs for football, basketball, hockey, baseball, soccer and rugby, from ESPN's game summary.</summary>
public class EspnGameTabsTests
{
    [Fact]
    public async Task Basketball_has_leaders_both_sides_team_stats_its_plays_by_period_and_a_box_score_of_starters_and_bench()
    {
        var details = await Details("nba-tabs.json", "basketball/nba", Sport.Basketball);

        var points = details.Leaders[0];
        Assert.Equal(("Points", "J. Tatum", "27", "PTS", "10/20 FG, 3/4 FT"), (points.Name, points.Away!.Name, points.Away.Value, points.Away.Label, points.Away.Summary));
        Assert.Equal("https://a.espncdn.com/i/headshots/nba/players/full/4065648.png", points.Away.Headshot);
        Assert.Equal(("D. Jenkins", "22"), (points.Home!.Name, points.Home.Value));
        Assert.Equal(new GameTeamStat(null, "FG", "45-84", "40-87"), details.TeamStats[0]);

        Assert.Equal(["1st", "2nd"], details.PlayGroups.Select(group => group.Label));
        var tipOff = details.PlayGroups[0].Plays[0];
        Assert.Equal(("12:00", "DET", 0, 0, false), (tipOff.When, tipOff.Team, tipOff.AwayScore, tipOff.HomeScore, tipOff.Scoring));

        var boston = details.Stats.Single(team => team.Team == "BOS");
        Assert.Equal(["Starters", "Bench"], boston.Sections.Select(section => section.Name));
        Assert.Equal(["MIN", "PTS", "FG"], boston.Sections[0].Columns.Take(3));
        Assert.Equal(("P. George", "F", "34"), (boston.Sections[0].Players[0].Name, boston.Sections[0].Players[0].Position, boston.Sections[0].Players[0].Values[0]));
        // A player who didn't play has no line, only why; the bench carries the team's totals.
        var benched = boston.Sections[1].Players.Single(player => player.Note is not null);
        Assert.Equal(("DNP-COACH'S DECISION", 0), (benched.Note, benched.Values.Count));
        Assert.Equal("117", boston.Sections[1].Totals![1]);
    }

    [Fact]
    public async Task Hockey_has_espns_game_leaders_and_marks_shots_and_penalties()
    {
        var details = await Details("nhl-tabs.json", "hockey/nhl", Sport.Hockey);

        Assert.Equal(["Goals", "Assists", "Points"], details.Leaders.Select(category => category.Name));
        var plays = details.PlayGroups.SelectMany(group => group.Plays).ToList();
        Assert.Equal("Kirby Dach Hooking against Pavel Zacha", Assert.Single(plays, play => play.Kind == "Penalty").Text);
        Assert.All(plays.Where(play => play.Scoring), play => Assert.Equal("Shot", play.Kind));
        Assert.Null(Assert.Single(plays, play => play.Text.Contains(" hit ", StringComparison.Ordinal)).Kind);
        // The skaters' group repeats the forwards and defense, so isn't a table of its own.
        Assert.Equal(["Forwards", "Defense", "Goalies"], details.Stats[0].Sections.Select(section => section.Name));
        Assert.Equal(["SA", "GA", "SV"], details.Stats[0].Sections[2].Columns.Take(3));
    }

    [Fact]
    public async Task Baseball_groups_its_at_bats_by_half_inning_with_whos_pitching()
    {
        var details = await Details("mlb-tabs.json", "baseball/mlb", Sport.Baseball);

        var top = details.PlayGroups[0];
        Assert.Equal(("Top 1st", "PHI", "Ray Kerr pitching for ATL"), (top.Label, top.Team, top.Note));
        Assert.Equal(["Turner flied out to right.", "Schwarber singled to left."], top.Plays.Take(2).Select(play => play.Text));
        Assert.Equal("Bottom 1st", details.PlayGroups[1].Label);
        Assert.Equal(["Hitting", "Pitching"], details.Stats[0].Sections.Select(section => section.Name));
        Assert.Equal(["AB", "R", "H", "RBI", "HR", "BB", "K", "AVG", "OBP", "SLG"], details.Stats[0].Sections[0].Columns);
        Assert.Empty(details.Leaders);
    }

    [Fact]
    public async Task Soccer_has_commentary_with_its_key_events_shares_as_percentages_and_player_stats_from_the_lineups()
    {
        var details = await Details("soccer-tabs.json", "soccer/eng.1", Sport.Soccer);

        Assert.Contains(details.Commentary, line => line.Kind == "Goal" && line.When == "17'");
        Assert.Null(details.Commentary[0].When);
        Assert.Contains(details.TeamStats, stat => stat.Label == "Possession" && stat.Home == "53.9%");
        Assert.Contains(details.TeamStats, stat => stat.Label == "Pass Completion %" && stat.Home == "80%");
        Assert.Equal(("Total Shots", "C. Palmer", "5"), (details.Leaders[0].Name, details.Leaders[0].Home!.Name, details.Leaders[0].Home!.Value));

        var chelsea = details.Stats.Single(team => team.Team == "CHE");
        Assert.Equal(["Goalkeepers", "Outfield Players"], chelsea.Sections.Select(section => section.Name));
        Assert.Equal(["SV", "GA", "YC", "RC"], chelsea.Sections[0].Columns);
        Assert.Equal(("Emiliano Martínez", "G"), (chelsea.Sections[0].Players[0].Name, chelsea.Sections[0].Players[0].Position));
        Assert.Empty(details.PlayGroups);
    }

    [Fact]
    public async Task Rugby_has_grouped_team_stats_lineups_from_the_replacements_on_and_its_table()
    {
        var details = await Details("rugby-tabs.json", "rugby/180659", Sport.Rugby);

        Assert.Contains(new GameTeamStat("General", "Territory", "56%", "44%"), details.TeamStats);
        var france = details.Lineups.Single(lineup => lineup.Team == "FRA");
        Assert.Equal([("15", true), ("16", false)], france.Players.Skip(1).Take(2).Select(player => (player.Jersey, player.Starter)));
        var table = Assert.Single(details.Standings);
        Assert.Equal(["GP", "W", "D", "L", "PD", "BP", "P"], table.Columns);
        Assert.Equal("England", table.Rows[0].Team);
        Assert.Equal("Player Stats", Assert.Single(details.Stats[0].Sections).Name);
    }

    [Fact]
    public async Task A_game_not_yet_started_has_each_sides_chance_of_winning()
    {
        var details = await Details("nba-predictor.json", "basketball/nba", Sport.Basketball);

        Assert.Equal(new GamePredictor(58.1, 41.9), details.Predictor);
    }

    [Fact]
    public async Task Hockey_has_each_sides_goalie_in_net_and_each_goals_scorer_and_assists()
    {
        // Detroit changed goalies: Tarasov started, Gibson, on the ice at the end, finished.
        var details = await Details("nhl-goalies.json", "hockey/nhl", Sport.Hockey);

        Assert.Equal(
        [
            new GameGoalie("DET", "John Gibson", "https://a.espncdn.com/i/headshots/nhl/players/full/2590824.png", "9", "11", ".818"),
            new GameGoalie("NJ", "Connor Hellebuyck", "https://a.espncdn.com/i/headshots/nhl/players/full/3020225.png", "25", "26", ".962"),
        ], details.Goalies);
        var scorer = details.Scoring[0].Scorer!;
        Assert.Equal(("Ben Chiarot", 1, "https://a.espncdn.com/i/headshots/nhl/players/full/5246.png"), (scorer.Name, scorer.SeasonGoals, scorer.Headshot));
        Assert.Equal([new GameAssist("Michael Brandsegg-Nygard", 9), new GameAssist("J.T. Compher", 5)], scorer.Assists);
    }

    [Fact]
    public async Task Only_hockey_names_its_goal_scorers_and_goalies()
    {
        var details = await Details("nba-tabs.json", "basketball/nba", Sport.Basketball);

        Assert.All(details.Scoring, play => Assert.Null(play.Scorer));
        Assert.Empty(details.Goalies);
    }

    [Theory]
    [InlineData("nfl-drive-plays.json", "football/nfl", Sport.Football, 4, new[] { "Gamecast", "Box Score", "Play-by-Play", "Team Stats", "Watch" })]
    [InlineData("nba-tabs.json", "basketball/nba", Sport.Basketball, 4, new[] { "Gamecast", "Box Score", "Play-by-Play", "Team Stats", "Watch" })]
    [InlineData("nhl-tabs.json", "hockey/nhl", Sport.Hockey, 3, new[] { "Gamecast", "Box Score", "Play-by-Play", "Team Stats", "Watch" })]
    [InlineData("mlb-tabs.json", "baseball/mlb", Sport.Baseball, 9, new[] { "Gamecast", "Box Score", "Play-by-Play", "Watch" })]
    [InlineData("soccer-tabs.json", "soccer/eng.1", Sport.Soccer, null, new[] { "Gamecast", "Team Stats", "Player Stats", "Commentary", "Watch" })]
    [InlineData("rugby-tabs.json", "rugby/180659", Sport.Rugby, null, new[] { "Summary", "Match Stats", "Player Stats", "Lineups", "Table", "Watch" })]
    public async Task Each_game_page_sport_sends_its_trimmed_tabs_and_regulation_once_started(
        string fixture, string key, Sport sport, int? regulation, string[] expectedTabs)
    {
        var details = await Details(fixture, key, sport);

        Assert.Equal(expectedTabs, details.Tabs.Select(tab => tab.Label));
        Assert.Equal(regulation, details.Regulation);
    }

    [Fact]
    public async Task Play_by_play_tabs_carry_their_sport_specific_renderer_kind()
    {
        Assert.Contains(GameDetailTab.Drives, (await Details("nfl-drive-plays.json", "football/nfl", Sport.Football)).Tabs);
        Assert.Contains(GameDetailTab.PeriodPlays, (await Details("nba-tabs.json", "basketball/nba", Sport.Basketball)).Tabs);
        Assert.Contains(GameDetailTab.PeriodPlays, (await Details("nhl-tabs.json", "hockey/nhl", Sport.Hockey)).Tabs);
        Assert.Contains(GameDetailTab.HalfInnings, (await Details("mlb-tabs.json", "baseball/mlb", Sport.Baseball)).Tabs);
    }

    [Theory]
    [InlineData(Sport.Football, "football/nfl", 4, new[] { "Gamecast", "Watch" })]
    [InlineData(Sport.Basketball, "basketball/nba", 4, new[] { "Gamecast", "Watch" })]
    [InlineData(Sport.Hockey, "hockey/nhl", 3, new[] { "Gamecast", "Watch" })]
    [InlineData(Sport.Baseball, "baseball/mlb", 9, new[] { "Gamecast", "Watch" })]
    [InlineData(Sport.Soccer, "soccer/eng.1", null, new[] { "Gamecast", "Watch" })]
    [InlineData(Sport.Rugby, "rugby/180659", null, new[] { "Summary", "Lineups", "Table", "Watch" })]
    public async Task An_upcoming_game_sends_only_gamecast_and_watch_and_rugby_its_lineups_and_table_too(
        Sport sport, string key, int? regulation, string[] expectedTabs)
    {
        const string upcomingSummary = """{"header":{"competitions":[{"status":{"type":{"state":"pre","name":"STATUS_SCHEDULED","completed":false}}}]}}""";
        var details = await DetailsJson(upcomingSummary, new League { Key = key, Name = key, Sport = sport });

        Assert.Equal(expectedTabs, details.Tabs.Select(tab => tab.Label));
        Assert.Equal(regulation, details.Regulation);
    }

    [Fact]
    public async Task Upcoming_basketball_fixture_sends_gamecast_and_watch_tabs()
    {
        var details = await Details("nba-predictor.json", "basketball/nba", Sport.Basketball);

        Assert.Equal([GameDetailTab.Gamecast, GameDetailTab.Watch], details.Tabs);
        Assert.Equal(4, details.Regulation);
    }

    [Fact]
    public async Task League_specific_regulation_periods_are_sent_for_halves_and_softball()
    {
        var collegeBasketball = new League { Key = "basketball/mens-college-basketball", Name = "NCAA Men's Basketball", Sport = Sport.Basketball, RegulationPeriods = 2 };
        var softball = new League { Key = "baseball/college-softball", Name = "NCAA Softball", Sport = Sport.Baseball, RegulationPeriods = 7 };

        Assert.Equal(2, (await DetailsJson("{}", collegeBasketball)).Regulation);
        Assert.Equal(7, (await DetailsJson("{}", softball)).Regulation);
    }

    [Theory]
    [InlineData(Sport.Cricket, "cricket/8048", new[] { "Scoring", "Stats", "Watch" })]
    [InlineData(Sport.Golf, "golf/pga", new[] { "Stats", "Watch" })]
    [InlineData(Sport.Racing, "racing/f1", new[] { "Stats", "Watch" })]
    [InlineData(Sport.Mma, "mma/ufc", new[] { "Stats", "Watch" })]
    [InlineData(Sport.Tennis, "tennis/atp", new[] { "Stats", "Watch" })]
    public async Task Other_sports_keep_scoremaps_own_tabs_and_no_regulation(Sport sport, string key, string[] expectedTabs)
    {
        var details = await DetailsJson("{}", new League { Key = key, Name = key, Sport = sport });

        Assert.Equal(expectedTabs, details.Tabs.Select(tab => tab.Label));
        Assert.Null(details.Regulation);
    }

    [Fact]
    public async Task Real_tennis_match_on_the_board_gains_its_score_tab_once_it_has_a_scoreline()
    {
        var atp = new League { Key = "tennis/atp", Name = "ATP", Sport = Sport.Tennis };
        await using var server = new ScoreMapServer();
        var live = TestGames.Game("101", atp.Key, server.Clock.GetUtcNow().AddMinutes(-30), ProviderStatus.InProgress, 1, 0, null, 2) with
        {
            Sets = [new ProviderSet(6, 4, HomeWon: true), new ProviderSet(3, 2)],
        };
        var upcoming = TestGames.Game("102", atp.Key, server.Clock.GetUtcNow().AddMinutes(15), ProviderStatus.Scheduled, null, null, null, null);
        server.Feed.SetScoreboard(atp.Key, live, upcoming);
        server.Feed.SetDetails("101", GameDetails.Empty with { Tabs = [GameDetailTab.Stats, GameDetailTab.Watch] });
        server.Feed.SetDetails("102", GameDetails.Empty with { Tabs = [GameDetailTab.Stats, GameDetailTab.Watch] });
        await using var viewer = await server.ConnectClientAsync();
        await viewer.NextSnapshotAsync();
        using var http = server.CreateClient();

        var liveDetails = await http.GetFromJsonAsync<GameDetails>("/api/game-details?id=101&league=ATP", TestContext.Current.CancellationToken);
        var upcomingDetails = await http.GetFromJsonAsync<GameDetails>("/api/game-details?id=102&league=ATP", TestContext.Current.CancellationToken);

        Assert.Equal([GameDetailTab.Score, GameDetailTab.Stats, GameDetailTab.Watch], liveDetails!.Tabs);
        Assert.Equal([GameDetailTab.Stats, GameDetailTab.Watch], upcomingDetails!.Tabs);
    }

    private static Task<GameDetails> Details(string fixture, string key, Sport sport) =>
        DetailsJson(File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "Fixtures", "Espn", fixture)),
            new League { Key = key, Name = key, Sport = sport });

    private static async Task<GameDetails> DetailsJson(string json, League league)
    {
        var provider = new EspnGameFeedProvider(
            new HttpClient(StubHttpHandler.Returning(json)) { BaseAddress = new Uri("https://espn.test/sports/") }, new FakeTimeProvider());
        var details = await provider.FetchGameDetailsAsync(league, "1", TestContext.Current.CancellationToken);
        return details!;
    }
}
