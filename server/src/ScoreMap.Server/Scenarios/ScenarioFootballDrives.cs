using ScoreMap.Server.GameFeed;
using ScoreMap.Server.Games;
using static ScoreMap.Server.Sports.Shared.ScenarioFabrication;

namespace ScoreMap.Server.Scenarios;

/// <summary>Replays the same made-up drives, play by play, up to the event clock or the welcome tour's play count.</summary>
internal static class ScenarioFootballDrives
{
    private const int SecondsPerPlay = 25;

    // A team's players in its plays: its quarterback, running backs and receivers, as its stats list them
    // (see ScenarioGameDetails.Sections), then its kicker, who also punts.
    private const int Quarterback = 0;
    private const int FirstRunningBack = 1;
    private const int FirstReceiver = 4;
    private const int Kicker = 8;

    private static readonly string[] RunGaps = ["left end", "left tackle", "left guard", "up the middle", "right guard", "right tackle", "right end"];
    private static readonly string[] PassSides = ["left", "middle", "right"];
    private static readonly string[] PassDirections = [.. PassSides.Select(side => $"short {side}"), .. PassSides.Select(side => $"deep {side}")];

    internal static List<GameDrive> At(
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

        for (var played = 0; played < totalPlays;)
        {
            var toHalfEnd = playsPerHalf - played % playsPerHalf;
            var available = Math.Min(totalPlays - played, toHalfEnd);
            var closingResult = final && played + available == totalPlays ? "End of Game"
                : available == toHalfEnd ? "End of Half" : null;
            var clock = new PlayClock(league, playsPerPeriod, played);
            var drive = Drive(league, game.Id, drives.Count, sides, homeOnOffense, available, closingResult, clock);
            drives.Add(drive);
            // A play that ends a drive shares its slot with the next drive's first, so a Live game is never between drives.
            played += drive.Plays!.Value - (drive.Outcome is not null && drive.Outcome != closingResult ? 1 : 0);
            homeOnOffense = !homeOnOffense;
        }

        return drives;
    }

    /// <summary>When each play of a drive is run, from the game's play the drive starts at: a play every SecondsPerPlay.</summary>
    private sealed record PlayClock(League League, int PlaysPerPeriod, int FirstPlay)
    {
        public string? When(int play)
        {
            var index = FirstPlay + play;
            var left = (League.PeriodClockMinutes ?? 15) * 60 - index % PlaysPerPeriod * SecondsPerPlay;
            return ClockLine.When(new ProviderScoringPlay("", "", 1 + index / PlaysPerPeriod, $"{left / 60}:{left % 60:00}"), League);
        }
    }

    private static GameDrive Drive(League league, string gameId, int driveNumber, ProviderSides sides, bool homeOnOffense, int available,
        string? closingResult, PlayClock clock)
    {
        var random = Seeded(gameId, $"drive {driveNumber}");
        // The plays' words from a random of their own, so the drive goes as it would without them.
        var words = Seeded(gameId, $"drive {driveNumber} plays");
        var offense = homeOnOffense ? sides.Home : sides.Away;
        var players = ScenarioGameDetails.Roster(league, offense.FullName, Kicker + 1).Select(Short).ToList();
        int FieldYard(int yard) => homeOnOffense ? 100 - yard : yard;
        string Label(int yard) => GameDrive.YardLabel(FieldYard(yard), sides.Away.Abbreviation, sides.Home.Abbreviation);

        // Work from the offense's own goal line until projecting the drive onto the field.
        var start = random.Next(18, 36);
        var ball = start;
        var firstDown = start + 10;
        var down = 1;
        var plays = 0;
        var playByPlay = new List<GameDrivePlay>();
        string? outcome = null;
        while (plays < available && outcome is null)
        {
            var downText = $"{Ordinal(down)} & {(firstDown == 100 ? "Goal" : (firstDown - ball).ToString(System.Globalization.CultureInfo.InvariantCulture))} at {Label(ball)}";
            var when = clock.When(plays);
            plays++;
            if (down == 4)
            {
                outcome = ball >= 63 ? "Field Goal" : "Punt";
                var text = outcome == "Field Goal"
                    ? $"{players[Kicker]} {100 - ball + 17} yard field goal is GOOD."
                    : $"{players[Kicker]} punts {words.Next(38, 56)} yards.";
                playByPlay.Add(new(text, when, downText, 0, outcome == "Field Goal", false));
            }
            else if (plays >= 3 && random.Next(24) == 0)
            {
                outcome = "Interception";
                playByPlay.Add(new($"{players[Quarterback]} pass {Pick(words, PassDirections)} intended for {Receiver(words, players)} INTERCEPTED.",
                    when, downText, 0, false, true));
            }
            else
            {
                var from = ball;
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
                playByPlay.Add(new(GainText(words, players, ball - from, ball == 100 ? null : Label(ball)), when, downText, ball - from,
                    ball == 100, false));
            }
        }
        if (plays == available)
            outcome ??= closingResult;

        var seconds = plays * SecondsPerPlay;
        return new GameDrive(offense.Abbreviation, outcome, outcome is "Touchdown" or "Field Goal", plays, ball - start,
            $"{seconds / 60}:{seconds % 60:00}", Label(start), Label(ball), playByPlay);
    }

    /// <summary>A run or a completed pass gaining <paramref name="yards"/>, to <paramref name="spot"/> or, with none, for a touchdown.</summary>
    private static string GainText(Random words, List<string> players, int yards, string? spot)
    {
        var play = words.Next(2) == 0
            ? $"{players[FirstRunningBack + words.Next(3)]} {Pick(words, RunGaps)}"
            : $"{players[Quarterback]} pass {(yards >= 12 ? "deep" : "short")} {Pick(words, PassSides)} to {Receiver(words, players)}";
        var gain = yards == 1 ? "1 yard" : $"{yards} yards";
        return spot is null ? $"{play} for {gain}, TOUCHDOWN." : $"{play} to {spot} for {gain}.";
    }

    private static string Receiver(Random words, List<string> players) => players[FirstReceiver + words.Next(4)];

    /// <summary>A player's name as ESPN's plays write it: "C.Stroud".</summary>
    private static string Short(string name) =>
        name.IndexOf(' ', StringComparison.Ordinal) is var space and > 0 ? $"{name[0]}.{name[(space + 1)..]}" : name;
}
