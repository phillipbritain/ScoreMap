using ScoreMap.Server.GameFeed;
using ScoreMap.Server.Games;
using ScoreMap.Server.Sports.Shared;
using static ScoreMap.Server.Sports.Shared.ScenarioFabrication;

namespace ScoreMap.Server.Sports;

/// <summary>A score that ends a drive, with the event clock at which the score changed.</summary>
internal sealed record FootballScore(bool Home, int Points, int Period, int SecondsLeft, string Team, string Text)
{
    internal ProviderScoringPlay Play => new(Team, Text, Period, FootballScoring.Clock(SecondsLeft));
    internal string Outcome => Points switch { 1 => "Extra Point", 2 => "Safety", 3 => "Field Goal", _ => "Touchdown" };
}

internal static class FootballScoring
{
    internal static IReadOnlyList<FootballScore> For(League league, ProviderGame game) =>
        game.FootballScores ?? Initial(league, game);

    // A scenario can start partway through play with just the totals. Put its most recent score at
    // that first clock and seed the earlier ones before it. After that, keep each actual scoring clock.
    private static List<FootballScore> Initial(League league, ProviderGame game)
    {
        var sides = game.Sides();
        var home = sides.Home.Score ?? 0;
        var away = sides.Away.Score ?? 0;
        var end = Position(league, game);
        var periodSeconds = (league.PeriodClockMinutes ?? 15) * 60;
        var elapsed = end.Period * periodSeconds - end.Left;
        var lastHome = home > 0 && (away == 0 || Seeded(game.Id, "first").Next(2) == 0);
        var scores = new List<FootballScore>();
        foreach (var isHome in new[] { !lastHome, lastHome })
        {
            var team = isHome ? sides.Home : sides.Away;
            var total = team.Score ?? 0;
            if (total <= 0)
                continue;
            var random = Seeded(game.Id, $"{team.Abbreviation} scoring");
            var players = Roster(league, team.FullName, FootballReplay.Kicker + 1);
            // A touchdown is the usual last score on first seeing a side with at least seven points.
            var lastPoints = isHome == lastHome ? Math.Min(7, total) : 0;
            foreach (var points in Points(total - lastPoints, random))
            {
                var at = random.Next(elapsed + 1);
                var period = Math.Min(end.Period, at / periodSeconds + 1);
                scores.Add(Make(team, players, isHome, points, period, period * periodSeconds - at, random));
            }
            foreach (var points in Points(lastPoints, random))
                scores.Add(Make(team, players, isHome, points, end.Period, end.Left, random));
        }
        return scores.OrderBy(s => s.Period).ThenByDescending(s => s.SecondsLeft).ToList();
    }

    internal static ProviderGame Advanced(League league, ProviderGame before, ProviderGame after)
    {
        var from = before.Sides();
        var to = after.Sides();
        var home = (to.Home.Score ?? 0) - (from.Home.Score ?? 0);
        var away = (to.Away.Score ?? 0) - (from.Away.Score ?? 0);
        if (home < 0 || away < 0)
            return after with { FootballScores = Initial(league, after) };
        var previous = For(league, before);
        if (home == 0 && away == 0)
            return after with { FootballScores = previous };

        var scores = previous.ToList();
        var (period, left) = Position(league, after);
        var random = Seeded(after.Id, $"{to.Home.Score}-{to.Away.Score}");
        foreach (var isHome in new[] { true, false })
        {
            var gained = isHome ? home : away;
            if (gained == 0)
                continue;
            var team = isHome ? to.Home : to.Away;
            var players = Roster(league, team.FullName, FootballReplay.Kicker + 1);
            foreach (var points in Points(gained, random))
                scores.Add(Make(team, players, isHome, points, period, left, random));
        }
        return after with { FootballScores = scores };
    }

    internal static (int Period, int Left) Position(League league, ProviderGame game)
    {
        var final = game.Status == ProviderStatus.Final;
        var period = Math.Max(final ? league.Regulation : 1, game.Period ?? 1);
        var length = (league.PeriodClockMinutes ?? 15) * 60;
        var left = final || game.Phase == ProviderPeriodPhase.Break ? 0
            : Math.Clamp((int)(PeriodClock.TimeLeft(game.DisplayClock)?.TotalSeconds ?? length / 2), 0, length);
        return (period, left);
    }

    internal static string Clock(int left) => $"{left / 60}:{left % 60:00}";

    private static IEnumerable<int> Points(int total, Random random)
    {
        for (var i = 0; total > 0 && i < 100; i++)
        {
            // Unusual totals can be written into scenarios or reached at the scenario play's score cap.
            var points = total switch
            {
                1 or 2 or 3 or 6 or 7 or 8 => total,
                4 => 2,
                5 => 3,
                _ => random.Next(10) switch { < 4 => 7, < 7 => 3, 7 => 6, 8 => 8, _ => 2 },
            };
            total -= points;
            yield return points;
        }
    }

    private static FootballScore Make(ProviderTeam team, List<string> players, bool home, int points, int period, int left, Random random)
    {
        var text = points switch
        {
            1 => $"{players[FootballReplay.Kicker]} extra point is GOOD.",
            2 => $"{team.Abbreviation} scores a safety.",
            3 => $"{players[FootballReplay.Kicker]} field goal is GOOD.",
            _ => $"{players[random.Next(1, FootballReplay.Kicker)]} scores a TOUCHDOWN.",
        };
        return new(home, points, period, left, team.Abbreviation, text);
    }
}
