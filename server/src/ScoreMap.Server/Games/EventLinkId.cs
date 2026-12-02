using ScoreMap.Server.GameFeed;

namespace ScoreMap.Server.Games;

/// <summary>An event link's league slug and provider identifier, with the tournament for a tennis match.</summary>
internal static class EventLinkId
{
    public static string For(League league, ProviderGame game) => game.ParentEventId is { } parent
        ? $"{LeagueSlug(league)}-{parent}~{game.Id}"
        : $"{LeagueSlug(league)}-{game.Id}";

    public static (League League, string Id, string? ParentId)? Parse(IReadOnlyList<League> leagues, string value)
    {
        if (value.Length > 200)
            return null;
        // Some league slugs contain hyphens, so the longest matching prefix wins.
        foreach (var (league, prefix) in leagues.Select(league => (league, LeagueSlug(league) + "-"))
                     .OrderByDescending(entry => entry.Item2.Length))
        {
            if (!value.StartsWith(prefix, StringComparison.Ordinal))
                continue;
            return value[prefix.Length..].Split('~') switch
            {
                [var id] when IsId(id) => (league, id, null),
                [var parent, var id] when IsId(parent) && IsId(id) => (league, id, parent),
                _ => null,
            };
        }
        return null;
    }

    private static string LeagueSlug(League league) => league.Key.Split('?', 2)[0].Split('/')[^1];

    private static bool IsId(string id) =>
        id.Length > 0 && id.All(c => char.IsAsciiLetterOrDigit(c) || c is '-' or '_' or '.');
}
