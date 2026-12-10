using ScoreMap.Server.GameFeed;
using ScoreMap.Server.Games;
using ScoreMap.Server.Scenarios;
using ScoreMap.Server.Sports.Shared;
using static ScoreMap.Server.Sports.Shared.ScenarioFabrication;

namespace ScoreMap.Server.Sports;

internal sealed class RacingFieldPlay : FieldPlay
{
    internal static readonly RacingFieldPlay Instance = new();
    private const int RaceLaps = 200;

    protected override double Through(ProviderField field, int period, ProviderPeriodPhase phase) =>
        (period - 1) / (double)RaceLaps;

    internal override ProviderField Reset(ProviderField field) =>
        ProviderField.TiedByScore(field.Entries.Select(e => e with { ToPar = null, Thru = null }));

    /// <summary>The front twelve's laps, laps led and pit stops.</summary>
    internal override GameStatSection Stats(ProviderGame game, ProviderField field)
    {
        var front = field.Entries.Take(12).ToList();
        var laps = game.Period ?? 0;
        return new GameStatSection("Running order", ["LAPS", "LED", "PITS"], front.Select((entrant, index) =>
        {
            var random = Seeded(game.Id, $"{entrant.Name} race");
            var completed = Math.Max(0, laps - (index == 0 ? 0 : random.Next(0, 3)));
            var led = (int)Math.Round(random.NextDouble() * Math.Min(completed, 40) / (index + 1));
            var pits = laps == 0 ? 0 : random.Next(0, 5);
            return new GameStatPlayer(entrant.Name, [Text(completed), Text(led), Text(pits)]);
        }).ToList());
    }

    protected override (ProviderGame Game, double Through) Advance(
        ProviderGame game, ProviderField field, double before, double through, Random random)
    {
        var entries = field.Entries.ToList();
        var previousLap = (int)(before * RaceLaps);
        var lap = (int)(through * RaceLaps);
        if (lap != previousLap && entries.Count > 1 && random.NextDouble() < 0.4)
        {
            var index = random.Next(entries.Count - 1);
            (entries[index], entries[index + 1]) = (entries[index + 1], entries[index]);
        }
        return (game with { Period = Math.Min(RaceLaps, lap + 1), Contest = ProviderField.TiedByScore(entries),
            Phase = ProviderPeriodPhase.Playing, DisplayClock = null }, through);
    }
}
