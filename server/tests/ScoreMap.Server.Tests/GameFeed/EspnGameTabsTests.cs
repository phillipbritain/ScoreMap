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

    private static async Task<GameDetails> Details(string fixture, string key, Sport sport)
    {
        var json = File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "Fixtures", "Espn", fixture));
        var provider = new EspnGameFeedProvider(
            new HttpClient(StubHttpHandler.Returning(json)) { BaseAddress = new Uri("https://espn.test/sports/") }, new FakeTimeProvider());
        var details = await provider.FetchGameDetailsAsync(new League { Key = key, Name = key, Sport = sport }, "1", TestContext.Current.CancellationToken);
        return details!;
    }
}
