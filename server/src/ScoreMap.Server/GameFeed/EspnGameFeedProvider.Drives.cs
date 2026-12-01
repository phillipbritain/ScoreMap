using ScoreMap.Server.Games;

namespace ScoreMap.Server.GameFeed;

public sealed partial class EspnGameFeedProvider
{
    /// <summary>A football game's drives so far, the one under way last.</summary>
    private static List<GameDrive> DriveList(SummaryDrives? drives)
    {
        var list = drives?.Previous ?? [];
        if (drives?.Current is { } current && !list.Any(drive => drive.Id == current.Id))
            list = [.. list, current];
        return list.Select(drive => drive.ToGameDrive()).OfType<GameDrive>().ToList();
    }

    private sealed record SummaryDrives(List<SummaryDrive>? Previous, SummaryDrive? Current);
    private sealed record SummaryDrive(string? Id, Team? Team, string? DisplayResult, bool? IsScore,
        int? OffensivePlays, int? Yards, Clock? TimeElapsed, SummaryFieldPosition? Start, SummaryFieldPosition? End)
    {
        public GameDrive? ToGameDrive() => !string.IsNullOrWhiteSpace(Team?.Abbreviation)
            ? new(Team.Abbreviation, DisplayResult, IsScore == true, OffensivePlays, Yards, TimeElapsed?.DisplayValue, Start?.Text, End?.Text)
            : null;
    }

    private sealed record SummaryFieldPosition(string? Text);
}
