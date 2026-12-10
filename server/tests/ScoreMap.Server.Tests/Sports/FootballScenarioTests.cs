using ScoreMap.Server.Games;
using ScoreMap.Server.Tests.Support;

namespace ScoreMap.Server.Tests.Sports;

/// <summary>Football in a scenario keeps its situation (down and distance, side in possession) through a quarter break the ball carries over.</summary>
public sealed class FootballScenarioTests
{
    /// <summary>A Live NFL game between KC (home) and LV (away), at a break after the given quarter.</summary>
    private static string AtBreakAfter(int quarter) => $$"""
        {
          "games": [ { "id": "chiefs-raiders", "league": "NFL",
                       "home": { "name": "Kansas City Chiefs", "abbreviation": "KC", "score": 24 },
                       "away": { "name": "Las Vegas Raiders", "abbreviation": "LV", "score": 20 },
                       "venue": { "name": "Arrowhead Stadium", "city": "Kansas City" },
                       "startsIn": "-2h", "status": "live", "period": {{quarter}}, "phase": "break" } ]
        }
        """;

    private static async Task<Game> ReceivedAsync(string scenario)
    {
        await using var server = new ScoreMapServer { Scenario = "test" };
        server.WriteScenario("test", scenario);
        await using var client = await server.ConnectClientAsync();
        return Assert.Single(await client.NextSnapshotAsync(), game => game.Id == "chiefs-raiders");
    }

    [Theory]
    [InlineData(1)]
    [InlineData(3)]
    public async Task A_quarter_break_keeps_the_down_and_distance_and_side_in_possession(int quarter)
    {
        var game = await ReceivedAsync(AtBreakAfter(quarter));

        Assert.Contains(game.Situation?.Possession, new[] { "KC", "LV" });
        Assert.Matches(@"^(1st|2nd|3rd|4th) & \d+ at (KC|LV) \d+$", game.Situation?.DownAndDistance);
    }

    [Fact]
    public async Task Halftime_has_no_side_in_possession()
    {
        var game = await ReceivedAsync(AtBreakAfter(2));

        Assert.Null(game.Situation);
    }
}
