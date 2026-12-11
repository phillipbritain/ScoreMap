using System.Text.Json.Serialization;

namespace ScoreMap.Server.Games;

/// <summary>A kind of tab in the event panel's details (see GLOSSARY.md, "Event details"). Sent to browsers by name.</summary>
[JsonConverter(typeof(JsonStringEnumConverter<DetailTabKind>))]
public enum DetailTabKind
{
    Gamecast,
    Summary,
    BoxScore,
    Drives,
    PeriodPlays,
    HalfInnings,
    TeamStats,
    Commentary,
    Lineups,
    Table,
    Score,
    Scoring,
    Stats,
    Watch,
}

/// <summary>One tab of an event's details: its <see cref="Kind"/> (which renderer draws it) and its <see cref="Label"/> on the tab bar.</summary>
public sealed record GameDetailTab(DetailTabKind Kind, string Label)
{
    public static GameDetailTab Gamecast { get; } = new(DetailTabKind.Gamecast, "Gamecast");
    public static GameDetailTab Summary { get; } = new(DetailTabKind.Summary, "Summary");
    public static GameDetailTab BoxScore { get; } = new(DetailTabKind.BoxScore, "Box Score");
    public static GameDetailTab PlayerStats { get; } = new(DetailTabKind.BoxScore, "Player Stats");
    public static GameDetailTab Drives { get; } = new(DetailTabKind.Drives, "Play-by-Play");
    public static GameDetailTab PeriodPlays { get; } = new(DetailTabKind.PeriodPlays, "Play-by-Play");
    public static GameDetailTab HalfInnings { get; } = new(DetailTabKind.HalfInnings, "Play-by-Play");
    public static GameDetailTab TeamStats { get; } = new(DetailTabKind.TeamStats, "Team Stats");
    public static GameDetailTab MatchStats { get; } = new(DetailTabKind.TeamStats, "Match Stats");
    public static GameDetailTab Commentary { get; } = new(DetailTabKind.Commentary, "Commentary");
    public static GameDetailTab Lineups { get; } = new(DetailTabKind.Lineups, "Lineups");
    public static GameDetailTab Table { get; } = new(DetailTabKind.Table, "Table");
    public static GameDetailTab Score { get; } = new(DetailTabKind.Score, "Score");
    public static GameDetailTab Scoring { get; } = new(DetailTabKind.Scoring, "Scoring");
    public static GameDetailTab Stats { get; } = new(DetailTabKind.Stats, "Stats");
    public static GameDetailTab Watch { get; } = new(DetailTabKind.Watch, "Watch");
}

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

    /// <summary>The tabs the event panel shows, in order, decided on the server (see GLOSSARY.md, "Event details").</summary>
    public IReadOnlyList<GameDetailTab> Tabs { get; init; } = [];

    /// <summary>How many periods make up regulation for the line score (<see cref="League.Regulation"/>); null where the event has no line score.</summary>
    public int? Regulation { get; init; }

    // The event panel's tabs for football, basketball, hockey, baseball, soccer and rugby (see GLOSSARY.md, "Event details").

    /// <summary>Game Leaders: a stat category a row, each side's leader in it (none where a side has none).</summary>
    public IReadOnlyList<GameLeaderCategory> Leaders { get; init; } = [];

    /// <summary>Hockey's goalies in net, a side each (away first), with their saves (see <see cref="GameGoalie"/>).</summary>
    public IReadOnlyList<GameGoalie> Goalies { get; init; } = [];

    /// <summary>A Live baseball event's batter and pitcher on Gamecast, with their stadium-board figures.</summary>
    public IReadOnlyList<GameAtBatLine> AtBat { get; init; } = [];

    /// <summary>Team Stats: a stat a row, each side's value, in the feed's order (rugby's in groups).</summary>
    public IReadOnlyList<GameTeamStat> TeamStats { get; init; } = [];

    /// <summary>
    /// Play-by-Play for basketball, hockey and baseball: a group a period, or a half-inning in baseball, its
    /// plays first to last. Football's are its <see cref="Drives"/>.
    /// </summary>
    public IReadOnlyList<GamePlayGroup> PlayGroups { get; init; } = [];

    /// <summary>Soccer's commentary, first to last.</summary>
    public IReadOnlyList<GameCommentary> Commentary { get; init; } = [];

    /// <summary>Rugby's lineups: each side's players by shirt number.</summary>
    public IReadOnlyList<GameLineup> Lineups { get; init; } = [];

    /// <summary>The chance each side wins, before the game starts; none where the feed gives none.</summary>
    public GamePredictor? Predictor { get; init; }

    /// <summary>Rugby's table: its groups' teams and their standing.</summary>
    public IReadOnlyList<GameStandings> Standings { get; init; } = [];
}

/// <summary>A stat category ("Passing Yards") and each side's leader in it.</summary>
public sealed record GameLeaderCategory(string Name, GameLeader? Away, GameLeader? Home);

/// <summary>
/// A side's leader in a category: their short name, position, headshot (ESPN's, none in a made-up game), main
/// stat's value and label ("253", "YDS"), and the rest of their line ("23/40, 1 TD, 2 INT").
/// </summary>
public sealed record GameLeader(string Name, string? Position, string? Headshot, string Value, string? Label, string? Summary);

/// <summary>
/// A team stat: its group (rugby's; none elsewhere), its name, each side's value as the feed writes it, and
/// whether it's a part of the stat above it (football's "Passing" under "1st Downs"), so shown indented.
/// </summary>
public sealed record GameTeamStat(string? Group, string Label, string? Away, string? Home, bool Indent = false);

/// <summary>
/// A period of plays (a half-inning in baseball): its name ("1st", "Top 3rd"), the side batting in a
/// half-inning (its abbreviation), a note ("T. Glasnow pitching for LAD"), and its plays, first to last.
/// </summary>
public sealed record GamePlayGroup(string Label, string? Team, string? Note, IReadOnlyList<GamePeriodPlay> Plays);

/// <summary>
/// A play: its clock ("11:11", none in baseball), what happened, the side it was (its abbreviation), the score
/// after it, whether it scored, and its kind where a filter picks it out ("Shot", "Penalty").
/// </summary>
public sealed record GamePeriodPlay(string? When, string Text, string? Team, int? AwayScore, int? HomeScore, bool Scoring, string? Kind = null);

/// <summary>A line of commentary: its minute ("45'+2'"), what it says, and its kind where it's a key event ("Goal", "Card", "Substitution").</summary>
public sealed record GameCommentary(string? When, string Text, string? Kind);

/// <summary>A side's lineup (its abbreviation), its players in shirt order.</summary>
public sealed record GameLineup(string Team, IReadOnlyList<GameLineupPlayer> Players);

/// <summary>A player in a lineup: their shirt number, name, position, and whether they start (rugby's 1 to 15).</summary>
public sealed record GameLineupPlayer(string? Jersey, string Name, string? Position, bool Starter);

/// <summary>Each side's chance of winning, in percent.</summary>
public sealed record GamePredictor(double Away, double Home);

/// <summary>A table: its name, its columns' headings and a row a team (its name and its values).</summary>
public sealed record GameStandings(string Title, IReadOnlyList<string> Columns, IReadOnlyList<GameStandingsRow> Rows);

public sealed record GameStandingsRow(string Team, IReadOnlyList<string> Values);

public sealed record GamePeriodScore(string Label, string? Home, string? Away);
public sealed record GameScoringPlay(string Team, string Text, string? When, int? HomeScore, int? AwayScore)
{
    /// <summary>Hockey's goal scorer and those who assisted, where the feed names them.</summary>
    public GameScorer? Scorer { get; init; }
}

/// <summary>
/// Who scored a hockey goal: their name, headshot and goals this season with this one (the feed's count), and
/// who assisted, each with their assists this season.
/// </summary>
public sealed record GameScorer(string Name, string? Headshot, int? SeasonGoals, IReadOnlyList<GameAssist> Assists);

/// <summary>A player who assisted on a hockey goal, and their assists this season with this one.</summary>
public sealed record GameAssist(string Name, int? SeasonAssists);

/// <summary>
/// A hockey side's goalie in net, else the last to play for it (as after the net is emptied for an extra
/// skater): their team (its abbreviation), name, headshot, and the box score's saves, shots against and save
/// percentage (".912"), as the feed writes them.
/// </summary>
public sealed record GameGoalie(string Team, string Name, string? Headshot, string? Saves, string? ShotsAgainst, string? SavePercentage);

/// <summary>One figure on an at-bat player's line, as a stadium's board labels it ("AVG", ".285").</summary>
public sealed record GameAtBatStat(string Label, string Value);

/// <summary>A Live baseball event's batter ("At bat") or pitcher ("Pitching") with their figures for Gamecast.</summary>
public sealed record GameAtBatLine(
    string Role, string Name, string? Team, string? Position, string? Headshot, IReadOnlyList<GameAtBatStat> Stats);

internal static class GameAtBat
{
    /// <summary>
    /// Builds Gamecast's At bat and Pitching cards by joining <paramref name="batter"/> and
    /// <paramref name="pitcher"/> against the box score (<paramref name="stats"/>), falling back to
    /// the feed's summary when a player isn't in the box score yet.
    /// </summary>
    internal static List<GameAtBatLine> From(
        GameFeed.SituationPlayer? batter,
        GameFeed.SituationPlayer? pitcher,
        string? possession,
        string? homeAbbr,
        string? awayAbbr,
        IReadOnlyList<GameStatTeam> stats)
    {
        var batting = batter?.Team ?? possession;
        var other = batting == homeAbbr ? awayAbbr : batting == awayAbbr ? homeAbbr : null;
        var fielding = pitcher?.Team ?? other;
        var lines = new List<GameAtBatLine>(2);
        if (batter is not null)
        {
            var row = BoxRow(stats, batting, "Hitting", batter);
            var today = row is not null ? HitsOfAtBats(row) : FirstPart(batter.Summary);
            lines.Add(new("At bat", batter.Name, batting, batter.Position, batter.Headshot, Present(
                ("Today", today),
                ("AVG", row?.Invoke("AVG") ?? batter.Season?.Average),
                ("HR", batter.Season?.HomeRuns),
                ("RBI", batter.Season?.RunsBattedIn))));
        }
        if (pitcher is not null)
        {
            var row = BoxRow(stats, fielding, "Pitching", pitcher);
            var figures = row is not null
                ? Present(
                    ("PC", row("PC-ST")?.Split('-')[0]),
                    ("IP", row("IP")),
                    ("K", row("K")),
                    ("ERA", row("ERA")))
                : Present(("Today", pitcher.Summary));
            lines.Add(new("Pitching", pitcher.Name, fielding, pitcher.Position, pitcher.Headshot, figures));
        }
        return lines;
    }

    private static Func<string, string?>? BoxRow(
        IReadOnlyList<GameStatTeam> stats, string? team, string table, GameFeed.SituationPlayer player)
    {
        var section = stats.FirstOrDefault(side => side.Team == team)?.Sections.FirstOrDefault(each => each.Name == table);
        if (section is null)
            return null;
        var found = section.Players.FirstOrDefault(each =>
            each.Name == player.ShortName || each.Name == player.Name);
        if (found is null || found.Values.Count == 0)
            return null;
        return column =>
        {
            var index = -1;
            for (var i = 0; i < section.Columns.Count; i++)
            {
                if (section.Columns[i] == column) { index = i; break; }
            }
            if (index < 0 || index >= found.Values.Count)
                return null;
            var value = found.Values[index];
            return string.IsNullOrWhiteSpace(value) ? null : value.Trim();
        };
    }

    private static string? HitsOfAtBats(Func<string, string?> row) =>
        row("H") is { } h && row("AB") is { } ab ? $"{h}-{ab}" : null;

    private static string? FirstPart(string? summary)
    {
        if (string.IsNullOrWhiteSpace(summary))
            return null;
        var comma = summary.IndexOf(',');
        var part = (comma >= 0 ? summary[..comma] : summary).Trim();
        return part.Length > 0 ? part : null;
    }

    private static List<GameAtBatStat> Present(params (string Label, string? Value)[] pairs) =>
        pairs.Where(pair => !string.IsNullOrWhiteSpace(pair.Value))
            .Select(pair => new GameAtBatStat(pair.Label, pair.Value!)).ToList();
}

/// <summary>A football drive: its team, how it ended (none while under way), its plays' count, yards and time,
/// where it started and ended, and its plays, first to last (<see cref="PlayByPlay"/>).</summary>
public sealed record GameDrive(string Team, string? Outcome, bool Scored, int? Plays, int? Yards, string? Duration, string? Start, string? End,
    IReadOnlyList<GameDrivePlay> PlayByPlay)
{
    /// <summary>Where the drive started, in yards from the driving team's own goal line (0–100).</summary>
    public int? StartYard { get; init; }

    /// <summary>Where the drive currently stands or ended, in yards from the driving team's own goal line (0–100).</summary>
    public int? EndYard { get; init; }

    /// <summary>The line to gain on an active drive, in yards from the driving team's own goal line (null on Goal or closed drive).</summary>
    public int? LineToGain { get; init; }

    /// <summary>A yard line, measured from the away team's goal line, as a drive's start or end gives it ("BUF 25", "50").</summary>
    internal static string YardLabel(int yard, string away, string home) => yard switch
    {
        50 => "50",
        < 50 => FormattableString.Invariant($"{away} {yard}"),
        _ => FormattableString.Invariant($"{home} {100 - yard}"),
    };

    /// <summary>Parses a spot ("NAVY 36", "50") into yards from the driving team's own goal line; null if it can't be read.</summary>
    internal static int? YardsFromOwnGoal(string? spot, string driving)
    {
        if (string.IsNullOrWhiteSpace(spot))
            return null;
        var parts = spot.Trim().Split(' ', StringSplitOptions.RemoveEmptyEntries);
        if (parts.Length == 1 && int.TryParse(parts[0], System.Globalization.CultureInfo.InvariantCulture, out var mid))
            return mid;
        if (parts.Length == 2 && int.TryParse(parts[1], System.Globalization.CultureInfo.InvariantCulture, out var yards))
            return string.Equals(parts[0], driving, StringComparison.Ordinal) ? yards : 100 - yards;
        return null;
    }

    /// <summary>Computes the line to gain (yards from own goal, under 100) after the last play of an active drive.</summary>
    internal static int? LineToGainFromLastPlay(GameDrivePlay? last, int? ball)
    {
        if (last?.Down is not { } before || last.Yards is not { } gained || ball is not { } at)
            return null;
        var match = System.Text.RegularExpressions.Regex.Match(before, @"^(\d)\D+&\s*(Goal|\d+)");
        if (!match.Success)
            return null;
        var goal = match.Groups[2].Value == "Goal";
        var distance = goal ? 100 - (at - gained) : int.Parse(match.Groups[2].Value, System.Globalization.CultureInfo.InvariantCulture);
        if (gained >= distance)
            return at + 10 < 100 ? at + 10 : null;
        var down = int.Parse(match.Groups[1].Value, System.Globalization.CultureInfo.InvariantCulture) + 1;
        if (down > 4 || goal)
            return null;
        var target = at + (distance - gained);
        return target < 100 ? target : null;
    }
}
/// <summary>
/// One play of a drive: what happened, as ESPN writes it; when ("Q1 12:58"); the down and distance before it
/// ("2nd & 8 at HOU 21"; none for a kickoff); the yards it gained; and whether it scored or turned the ball over.
/// </summary>
public sealed record GameDrivePlay(string Text, string? When, string? Down, int? Yards, bool Scored, bool Turnover);
public sealed record GameStatTeam(string Team, IReadOnlyList<GameStatSection> Sections);
/// <summary>
/// A table of a team's players' stats (a box score's group: "Passing", "Starters"): its columns and players,
/// and the team's totals where the feed gives them.
/// </summary>
public sealed record GameStatSection(string Name, IReadOnlyList<string> Columns, IReadOnlyList<GameStatPlayer> Players)
{
    public IReadOnlyList<string>? Totals { get; init; }
}

/// <summary>A player's line: their name and values, their position, and why they didn't play ("DNP-COACH'S DECISION").</summary>
public sealed record GameStatPlayer(string Name, IReadOnlyList<string> Values)
{
    public string? Position { get; init; }
    public string? Note { get; init; }
}
public sealed record GameVideo(string Title, string Url, int? Duration, DateTimeOffset? PublishedAt = null,
    string? ThumbnailUrl = null, VideoPlayback? Playback = null);

public sealed record VideoPlayback(string Kind, string Url);
