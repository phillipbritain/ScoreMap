using ScoreMap.Server.GameFeed;
using ScoreMap.Server.Games;
using ScoreMap.Server.Scenarios;
using ScoreMap.Server.Sports.Shared;
using static ScoreMap.Server.Sports.Shared.ScenarioFabrication;

namespace ScoreMap.Server.Sports;

internal sealed class GolfFieldPlay : FieldPlay
{
    internal static readonly GolfFieldPlay Instance = new();

    protected override double Through(ProviderField field, int period, ProviderPeriodPhase phase) =>
        (period - 1 + (phase == ProviderPeriodPhase.Break ? 0.5 : (field.Entries.FirstOrDefault()?.Thru ?? 0) / 36.0)) / 4;

    internal override ProviderField Reset(ProviderField field) =>
        ProviderField.TiedByScore(field.Entries.Select(e => e with { ToPar = 0, Thru = 0 }));

    /// <summary>The front ten's strokes in each round played, and their total.</summary>
    internal override GameStatSection Stats(ProviderGame game, ProviderField field)
    {
        var front = field.Entries.Take(10).ToList();
        var rounds = game.Status == ProviderStatus.Final ? 4 : Math.Clamp(game.Period ?? 1, 1, 4);
        var columns = Enumerable.Range(1, rounds).Select(round => $"R{round}").Append("TOT").ToList();
        return new GameStatSection("Rounds", columns, front.Select(entrant =>
        {
            var strokes = Enumerable.Range(1, rounds).Select(round =>
            {
                var full = Seeded(game.Id, $"{entrant.Name} round {round}").Next(64, 77);
                // The round under way counts the holes played of it.
                var holes = round < rounds || game.Status == ProviderStatus.Final ? 18 : entrant.Thru ?? 18;
                return (int)Math.Round(full * holes / 18.0);
            }).ToList();
            return new GameStatPlayer(entrant.Name, [.. strokes.Select(Text), Text(strokes.Sum())]);
        }).ToList());
    }

    protected override (ProviderGame Game, double Through) Advance(
        ProviderGame game, ProviderField field, double before, double through, Random random)
    {
        var entries = field.Entries.ToList();
        // Each day is half play, half night; the last day finishes at its last hole.
        var day = Math.Min(3, (int)(through * 4));
        var within = through * 4 - day;
        var holes = Math.Min(18, (int)(within * 36));
        var oldDay = Math.Min(3, (int)(before * 4));
        var oldHoles = Math.Min(18, (int)((before * 4 - oldDay) * 36));
        if (holes != oldHoles || day != oldDay)
            entries = entries.Select(e => e with { ToPar = (e.ToPar ?? 0) + random.Next(-1, 2), Thru = holes }).ToList();
        entries = entries.OrderBy(e => e.ToPar).ToList();
        var phase = holes == 18 && day < 3 ? ProviderPeriodPhase.Break : ProviderPeriodPhase.Playing;
        if (through >= 0.875)
            through = 1;
        return (game with { Period = day + 1, Contest = ProviderField.TiedByScore(entries), Phase = phase, DisplayClock = null }, through);
    }
}
