using ScoreMap.Server.GameFeed;
using ScoreMap.Server.Games;
using static ScoreMap.Server.Sports.Shared.ScenarioFabrication;

namespace ScoreMap.Server.Scenarios;

/// <summary>Replays the same made-up drives up to the event clock or the welcome tour's play count.</summary>
internal static class ScenarioFootballDrives
{
    private const int SecondsPerPlay = 25;

    internal static (List<GameDrive> Drives, GameDriveChart? Chart) At(
        League league, ProviderGame game, ProviderSides sides, double? elapsedInPeriod, int? tourPlays)
    {
        var playsPerPeriod = (league.PeriodClockMinutes ?? 15) * 60 / SecondsPerPlay;
        var playsPerHalf = playsPerPeriod * Math.Max(1, league.Regulation / 2);
        var final = game.Status == ProviderStatus.Final;
        var period = final ? Math.Max(league.Regulation, game.Period ?? 1) : Math.Max(1, game.Period ?? 1);
        var playsInPeriod = final || game.Phase == ProviderPeriodPhase.Break
            ? playsPerPeriod
            : Math.Min(playsPerPeriod, 1 + (int)((elapsedInPeriod ?? 0.5) * playsPerPeriod));
        var totalPlays = (period - 1) * playsPerPeriod + playsInPeriod + Math.Clamp(tourPlays ?? 0, 0, 500);
        var homeOnOffense = Seeded(game.Id, "first drive").Next(2) == 0;
        var drives = new List<GameDrive>();
        GameDriveChart? chart = null;

        for (var played = 0; played < totalPlays;)
        {
            var toHalfEnd = playsPerHalf - played % playsPerHalf;
            var available = Math.Min(totalPlays - played, toHalfEnd);
            var closingResult = final && played + available == totalPlays ? "End of Game"
                : available == toHalfEnd ? "End of Half" : null;
            chart = Drive(game.Id, drives.Count, sides, homeOnOffense, available, closingResult);
            drives.Add(chart.Drive);
            played += chart.Drive.Plays!.Value;
            homeOnOffense = !homeOnOffense;
        }

        return (drives, game.Status == ProviderStatus.InProgress ? chart : null);
    }

    private static GameDriveChart Drive(string gameId, int driveNumber, ProviderSides sides, bool homeOnOffense, int available, string? closingResult)
    {
        var random = Seeded(gameId, $"drive {driveNumber}");
        var offense = homeOnOffense ? sides.Home : sides.Away;
        // Work from the offense's own goal line until projecting the drive onto the field.
        var start = random.Next(18, 36);
        var ball = start;
        var lastPlayStart = start;
        var firstDown = start + 10;
        var down = 1;
        var plays = 0;
        string? outcome = null;
        while (plays < available && outcome is null)
        {
            lastPlayStart = ball;
            plays++;
            if (down == 4)
                outcome = ball >= 63 ? "Field Goal" : "Punt";
            else if (plays >= 3 && random.Next(24) == 0)
                outcome = "Interception";
            else
            {
                ball = Math.Min(100, ball + random.Next(1, 16));
                if (ball == 100)
                    outcome = "Touchdown";
                else if (ball >= firstDown)
                {
                    down = 1;
                    firstDown = Math.Min(100, ball + 10);
                }
                else
                    down++;
            }
        }
        if (plays == available)
            outcome ??= closingResult;

        int FieldYard(int yard) => homeOnOffense ? 100 - yard : yard;
        string Label(int yard) => GameDriveChart.YardLabel(FieldYard(yard), sides.Away.Abbreviation, sides.Home.Abbreviation);
        var seconds = plays * SecondsPerPlay;
        var drive = new GameDrive(offense.Abbreviation, outcome, outcome is "Touchdown" or "Field Goal", plays, ball - start,
            $"{seconds / 60}:{seconds % 60:00}", Label(start), Label(ball));
        var downText = outcome is null ? $"{Ordinal(down)} & {(firstDown == 100 ? "Goal" : (firstDown - ball).ToString())}" : null;
        return new(driveNumber.ToString(System.Globalization.CultureInfo.InvariantCulture), drive,
            FieldYard(start), FieldYard(ball), Label(ball), downText, new(FieldYard(lastPlayStart), FieldYard(ball)));
    }
}
