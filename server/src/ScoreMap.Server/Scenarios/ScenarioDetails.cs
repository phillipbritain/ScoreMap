using ScoreMap.Server.GameFeed;
using ScoreMap.Server.Games;
using ScoreMap.Server.Sports;
using ScoreMap.Server.Sports.Shared;

namespace ScoreMap.Server.Scenarios;

/// <summary>Routes scenario detail to its league-bound sport session; unknown leagues pass through.</summary>
internal sealed class ScenarioDetails(IReadOnlyList<League> leagues)
{
    private readonly Dictionary<string, SportScenarioDetails> _details = leagues.ToDictionary(
        league => league.Key, league => ScenarioSports.For(league).CreateDetails());

    private readonly Dictionary<string, League> _leagues = leagues.ToDictionary(league => league.Key);

    // Calls are serialized by the scenario provider, as are the sport sessions they use.
    // Each game gets the networks its event panel lists (see ScenarioGameDetails.Tv).
    public IReadOnlyList<ProviderGame> Fill(string leagueKey, IReadOnlyList<ProviderGame> games)
    {
        if (!_details.TryGetValue(leagueKey, out var details)) return games;
        var league = _leagues[leagueKey];
        return details.Fill(games).Select(game => game with { Tv = ScenarioGameDetails.Tv(league, game) }).ToList();
    }
}
