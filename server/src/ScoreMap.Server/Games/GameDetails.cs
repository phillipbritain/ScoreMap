namespace ScoreMap.Server.Games;

/// <summary>Details for one selected game, served separately from the live scoreboard.</summary>
public sealed record GameDetails(
    IReadOnlyList<GamePeriodScore> PeriodScores,
    string? HomeTotal,
    string? AwayTotal,
    IReadOnlyList<GameScoringPlay> Scoring,
    IReadOnlyList<GameDrive> Drives,
    IReadOnlyList<GameStatTeam> Stats,
    IReadOnlyList<GameVideo> Videos,
    IReadOnlyList<string> Broadcasts)
{
    public static GameDetails Empty { get; } = new([], null, null, [], [], [], [], []);
}

public sealed record GamePeriodScore(string Label, string? Home, string? Away)
{
    /// <summary>
    /// The heading for a line score's <paramref name="period"/> (from 1) in <paramref name="league"/>: an
    /// inning's number, "P2", "H1" or "Q3", then "OT", "OT2" and so on past regulation.
    /// </summary>
    public static string LabelFor(League league, int period) => league.Sport switch
    {
        Sport.Baseball => period.ToString(System.Globalization.CultureInfo.InvariantCulture),
        _ when period > league.Regulation => period == league.Regulation + 1 ? "OT" : $"OT{period - league.Regulation}",
        Sport.Hockey => $"P{period}",
        Sport.Basketball when league.Regulation == 2 => $"H{period}",
        _ => $"Q{period}",
    };
}
public sealed record GameScoringPlay(string Team, string Text, string? When, int? HomeScore, int? AwayScore);
/// <summary>A football drive: its team, how it ended (none while under way), its plays' count, yards and time,
/// where it started and ended, and its plays, first to last (<see cref="PlayByPlay"/>).</summary>
public sealed record GameDrive(string Team, string? Outcome, bool Scored, int? Plays, int? Yards, string? Duration, string? Start, string? End,
    IReadOnlyList<GameDrivePlay> PlayByPlay)
{
    /// <summary>A yard line, measured from the away team's goal line, as a drive's start or end gives it ("BUF 25", "50").</summary>
    internal static string YardLabel(int yard, string away, string home) => yard switch
    {
        50 => "50",
        < 50 => FormattableString.Invariant($"{away} {yard}"),
        _ => FormattableString.Invariant($"{home} {100 - yard}"),
    };
}
/// <summary>
/// One play of a drive: what happened, as ESPN writes it; when ("Q1 12:58"); the down and distance before it
/// ("2nd & 8 at HOU 21"; none for a kickoff); the yards it gained; and whether it scored or turned the ball over.
/// </summary>
public sealed record GameDrivePlay(string Text, string? When, string? Down, int? Yards, bool Scored, bool Turnover);
public sealed record GameStatTeam(string Team, IReadOnlyList<GameStatSection> Sections);
public sealed record GameStatSection(string Name, IReadOnlyList<string> Columns, IReadOnlyList<GameStatPlayer> Players);
public sealed record GameStatPlayer(string Name, IReadOnlyList<string> Values);
public sealed record GameVideo(string Title, string Url, int? Duration, DateTimeOffset? PublishedAt = null,
    string? ThumbnailUrl = null, VideoPlayback? Playback = null);

public sealed record VideoPlayback(string Kind, string Url);
