using ScoreMap.Server.Games;
using ScoreMap.Server.Sports;

namespace ScoreMap.Server.GameFeed;

public sealed partial class EspnGameFeedProvider
{
    /// <summary>A football game's drives so far, the one under way last, each with its plays.</summary>
    private static List<GameDrive> DriveList(SummaryDrives? drives, League league)
    {
        var list = drives?.Previous ?? [];
        if (drives?.Current is { } current && !list.Any(drive => drive.Id == current.Id))
            list = [.. list, current];
        return list.Select(drive => drive.ToGameDrive(league)).OfType<GameDrive>().ToList();
    }

    private sealed record SummaryDrives(List<SummaryDrive>? Previous, SummaryDrive? Current);
    private sealed record SummaryDrive(string? Id, Team? Team, string? DisplayResult, bool? IsScore,
        int? OffensivePlays, int? Yards, Clock? TimeElapsed, SummaryFieldPosition? Start, SummaryFieldPosition? End,
        List<SummaryDrivePlay>? Plays)
    {
        public GameDrive? ToGameDrive(League league)
        {
            if (string.IsNullOrWhiteSpace(Team?.Abbreviation))
                return null;
            var plays = (Plays ?? []).Select(play => play.ToGameDrivePlay(league)).OfType<GameDrivePlay>().ToList();
            var startYard = GameDrive.YardsFromOwnGoal(Start?.Text, Team.Abbreviation);
            var endYard = GameDrive.YardsFromOwnGoal(End?.Text, Team.Abbreviation);
            return new(Team.Abbreviation, DisplayResult, IsScore == true, OffensivePlays, Yards, TimeElapsed?.DisplayValue, Start?.Text, End?.Text, plays)
            {
                StartYard = startYard,
                EndYard = endYard,
                LineToGain = DisplayResult is null ? GameDrive.LineToGainFromLastPlay(plays.LastOrDefault(), endYard) : null,
            };
        }
    }

    private sealed record SummaryFieldPosition(string? Text);

    // A play's Start is the down and distance before it; ESPN gives none for a kickoff.
    private sealed record SummaryDrivePlay(string? Text, PlayPeriod? Period, Clock? Clock, SummaryPlayStart? Start,
        int? StatYardage, bool? ScoringPlay, bool? IsTurnover)
    {
        public GameDrivePlay? ToGameDrivePlay(League league) => string.IsNullOrWhiteSpace(Text)
            ? null
            : new(Text.Trim(), SportRules.For(league.Sport).When(new ProviderScoringPlay("", Text, Period?.Number, Clock?.DisplayValue), league),
                NullIfBlank(Start?.DownDistanceText), StatYardage, ScoringPlay == true, IsTurnover == true);
    }

    private sealed record SummaryPlayStart(string? DownDistanceText);
}
