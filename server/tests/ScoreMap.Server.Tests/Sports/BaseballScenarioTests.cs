using ScoreMap.Server.Games;
using ScoreMap.Server.Tests.Support;

namespace ScoreMap.Server.Tests.Sports;

/// <summary>Baseball in a scenario has nobody at bat between innings: no count, runners, batter or pitcher.</summary>
public sealed class BaseballScenarioTests
{
    /// <summary>A Live MLB game between NYY (home) and BOS (away), in the 5th inning's given phase.</summary>
    private static string InFifth(string phase) => $$"""
        {
          "games": [ { "id": "yankees-red-sox", "league": "MLB",
                       "home": { "name": "New York Yankees", "abbreviation": "NYY", "score": 3 },
                       "away": { "name": "Boston Red Sox", "abbreviation": "BOS", "score": 2 },
                       "venue": { "name": "Yankee Stadium", "city": "Bronx" },
                       "startsIn": "-2h", "status": "live", "period": 5, "phase": "{{phase}}" } ]
        }
        """;

    private static async Task<Game> ReceivedAsync(string scenario)
    {
        await using var server = new ScoreMapServer { Scenario = "test" };
        server.WriteScenario("test", scenario);
        await using var client = await server.ConnectClientAsync();
        return Assert.Single(await client.NextSnapshotAsync(), game => game.Id == "yankees-red-sox");
    }

    [Theory]
    [InlineData("inningMiddle")]
    [InlineData("inningEnd")]
    public async Task Between_innings_nobody_is_at_bat(string phase)
    {
        var game = await ReceivedAsync(InFifth(phase));

        Assert.Null(game.Situation);
    }

    [Fact]
    public async Task During_a_half_inning_someone_is_at_bat()
    {
        var game = await ReceivedAsync(InFifth("inningTop"));

        Assert.NotNull(game.Situation?.Balls);
        Assert.NotNull(game.Situation?.Batter);
    }
}
