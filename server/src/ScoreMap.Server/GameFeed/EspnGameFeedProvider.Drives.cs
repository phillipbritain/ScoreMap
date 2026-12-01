using System.Globalization;
using ScoreMap.Server.Games;

namespace ScoreMap.Server.GameFeed;

public sealed partial class EspnGameFeedProvider
{
    private static List<GameDrive> DriveList(SummaryDrives? drives)
    {
        var list = drives?.Previous ?? [];
        if (drives?.Current is { } current && !list.Any(drive => drive.Id == current.Id))
            list = [.. list, current];
        return list.Select(drive => drive.ToGameDrive()).OfType<GameDrive>().ToList();
    }

    private static GameDriveChart? ReadDriveChart(SummaryDrives? drives, Team? away, Team? home)
    {
        if (drives is null || away?.Abbreviation is not { Length: > 0 } awayName || home?.Abbreviation is not { Length: > 0 } homeName)
            return null;

        var previous = drives.Previous?.LastOrDefault();
        var current = drives.Current;
        var chart = current is not null && !(current.Outcome is null && previous?.Id == current.Id && previous?.Outcome is not null)
            ? Chart(current, awayName, homeName)
            : null;
        chart ??= drives.Previous?.AsEnumerable().Reverse().Where(drive => drive.Outcome is not null)
            .Select(drive => Chart(drive, awayName, homeName)).OfType<GameDriveChart>().FirstOrDefault();

        return chart is null ? null : chart with { AwayColor = TeamColor(away.Color), HomeColor = TeamColor(home.Color) };
    }

    private static GameDriveChart? Chart(SummaryDrive source, string away, string home)
    {
        if (source.Id is not { Length: > 0 } id || source.ToGameDrive() is not { } drive
            || (drive.Team != away && drive.Team != home))
            return null;

        // While the drive catches up, ESPN can put its start on a goal line. The first play
        // gives the actual spot, after the kickoff when ESPN includes it in the drive.
        var firstPlay = source.Plays?.FirstOrDefault(play => play.IsFieldPlay);
        var reportedStart = FieldYard(source.Start, away, home);
        var start = reportedStart is > 0 and < 100
            ? reportedStart
            : FieldYard(firstPlay?.IsKickoff == true ? firstPlay.End : firstPlay?.Start, away, home) ?? reportedStart;
        if (start is not { } startYard)
            return null;

        var outcome = source.Outcome;
        var scoringPlay = outcome == "Touchdown" ? source.Plays?.LastOrDefault(play => play.IsTouchdown) : null;
        var lastPlay = scoringPlay ?? source.Plays?.LastOrDefault(play => play.IsFieldPlay);
        var playEnd = lastPlay?.End;
        var playEndYard = FieldYard(playEnd, away, home);
        var driveEndYard = FieldYard(source.End, away, home);
        // The scoring play can reach the end zone before the drive end updates. After a turnover,
        // ESPN can give the return spot as the drive end, so keep the offense's net yards instead.
        var touchdown = outcome == "Touchdown" && playEndYard == (drive.Team == home ? 0 : 100);
        var turnoverEnd = (outcome?.StartsWith("Interception", StringComparison.Ordinal) == true
            || outcome?.StartsWith("Fumble", StringComparison.Ordinal) == true) && drive.Yards is >= -100 and <= 100
            ? startYard + (drive.Team == home ? -drive.Yards : drive.Yards)
            : null;
        var ball = outcome is null || touchdown ? playEndYard ?? driveEndYard
            : (turnoverEnd is >= 0 and <= 100 ? turnoverEnd : driveEndYard) ?? playEndYard;
        if (ball is not { } ballYard)
            return null;

        var down = outcome is null ? playEnd?.DownText ?? source.End?.DownText : null;
        var ballOn = GameDriveChart.YardLabel(ballYard, away, home);
        var play = FieldYard(lastPlay?.Start, away, home) is { } playStart && playEndYard is { } playEndSpot
            ? new GameDrivePlay(playStart, playEndSpot)
            : null;
        var chartDrive = drive with { Outcome = outcome, Start = GameDriveChart.YardLabel(startYard, away, home), End = ballOn };
        return new(id, chartDrive, startYard, ballYard, ballOn, down, play);
    }

    // ESPN's numeric yard lines are measured from the home goal line for both teams.
    private static int? FieldYard(SummaryFieldPosition? position, string away, string home)
    {
        if (position?.YardLine is >= 0 and <= 100)
            return 100 - position.YardLine;
        var parts = (position?.PossessionText ?? position?.Text)?.Trim().Split(' ', 2);
        if (parts is ["50"])
            return 50;
        if (parts is [var team, var yard] && int.TryParse(yard, NumberStyles.None, CultureInfo.InvariantCulture, out var yards)
            && yards is >= 0 and <= 50)
            return team == away ? yards : team == home ? 100 - yards : null;
        return null;
    }

    private static string? TeamColor(string? color) => color is { Length: 6 } && color.All(char.IsAsciiHexDigit) ? "#" + color : null;

    private sealed record SummaryDrives(List<SummaryDrive>? Previous, SummaryDrive? Current);
    private sealed record SummaryDrive(string? Id, Team? Team, string? DisplayResult, bool? IsScore,
        int? OffensivePlays, int? Yards, Clock? TimeElapsed, SummaryFieldPosition? Start, SummaryFieldPosition? End,
        List<SummaryDrivePlay>? Plays)
    {
        public string? Outcome => string.IsNullOrWhiteSpace(DisplayResult) || DisplayResult.Equals("In Progress", StringComparison.OrdinalIgnoreCase)
            ? null : DisplayResult;

        public GameDrive? ToGameDrive() => !string.IsNullOrWhiteSpace(Team?.Abbreviation)
            ? new(Team.Abbreviation, DisplayResult, IsScore == true, OffensivePlays, Yards, TimeElapsed?.DisplayValue, Start?.Text, End?.Text)
            : null;
    }

    private sealed record SummaryDrivePlay(SummaryPlayType? Type, SummaryFieldPosition? Start, SummaryFieldPosition? End)
    {
        public bool IsFieldPlay => Type?.Id switch
        {
            "2" or "65" or "66" => false, // End of quarter, half, game
            "21" or "74" or "75" => false, // Timeout, official timeout, two-minute warning
            _ => true,
        };
        public bool IsKickoff => Type?.Id == "53";
        public bool IsTouchdown => Type?.Text?.EndsWith("Touchdown", StringComparison.OrdinalIgnoreCase) == true;
    }
    private sealed record SummaryPlayType(string? Id, string? Text);
    private sealed record SummaryFieldPosition(string? Text, int? YardLine, string? PossessionText,
        string? ShortDownDistanceText, string? DownDistanceText)
    {
        public string? DownText => ShortDownDistanceText ?? DownDistanceText?.Split(" at ", 2)[0];
    }
}
