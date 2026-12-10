using System.Globalization;
using System.Text.RegularExpressions;
using ScoreMap.Server.Games;

namespace ScoreMap.Server.GameFeed;

/// <summary>
/// The parts of ESPN's game summary for the event panel's tabs in football, basketball, hockey, baseball,
/// soccer and rugby (see <see cref="GameDetails"/>): Game Leaders, the box score, Team
/// Stats, Play-by-Play, commentary, lineups, the Matchup Predictor and rugby's table.
/// </summary>
public sealed partial class EspnGameFeedProvider
{
    private static bool HasLineScore(Sport sport) =>
        sport is Sport.Football or Sport.Basketball or Sport.Hockey or Sport.Baseball;

    private static IReadOnlyList<GameDetailTab> TabsFor(Sport sport, bool upcoming) => sport switch
    {
        Sport.Football => upcoming
            ? [GameDetailTab.Gamecast, GameDetailTab.Watch]
            : [GameDetailTab.Gamecast, GameDetailTab.BoxScore, GameDetailTab.Drives, GameDetailTab.TeamStats, GameDetailTab.Watch],
        Sport.Basketball or Sport.Hockey => upcoming
            ? [GameDetailTab.Gamecast, GameDetailTab.Watch]
            : [GameDetailTab.Gamecast, GameDetailTab.BoxScore, GameDetailTab.PeriodPlays, GameDetailTab.TeamStats, GameDetailTab.Watch],
        Sport.Baseball => upcoming
            ? [GameDetailTab.Gamecast, GameDetailTab.Watch]
            : [GameDetailTab.Gamecast, GameDetailTab.BoxScore, GameDetailTab.HalfInnings, GameDetailTab.Watch],
        Sport.Soccer => upcoming
            ? [GameDetailTab.Gamecast, GameDetailTab.Watch]
            : [GameDetailTab.Gamecast, GameDetailTab.TeamStats, GameDetailTab.PlayerStats, GameDetailTab.Commentary, GameDetailTab.Watch],
        Sport.Rugby => upcoming
            ? [GameDetailTab.Summary, GameDetailTab.Lineups, GameDetailTab.Table, GameDetailTab.Watch]
            : [GameDetailTab.Summary, GameDetailTab.MatchStats, GameDetailTab.PlayerStats, GameDetailTab.Lineups, GameDetailTab.Table, GameDetailTab.Watch],
        Sport.Cricket => [GameDetailTab.Scoring, GameDetailTab.Stats, GameDetailTab.Watch],
        _ => [GameDetailTab.Stats, GameDetailTab.Watch],
    };

    private static GameDetails WithTabs(GameDetails details, Summary summary, League league)
    {
        var competition = summary.Header?.Competitions?.FirstOrDefault();
        var upcoming = competition?.Status?.Type?.State == "pre";
        var tabs = TabsFor(league.Sport, upcoming);
        if (league.Sport is not (Sport.Football or Sport.Basketball or Sport.Hockey or Sport.Baseball or Sport.Soccer or Sport.Rugby))
            return details with { Tabs = tabs };
        var competitors = competition?.Competitors ?? [];
        var sides = new Sides(competitors);
        return details with
        {
            Tabs = tabs,
            Regulation = HasLineScore(league.Sport) ? league.Regulation : null,
            Stats = league.Sport is Sport.Soccer or Sport.Rugby ? RosterStats(summary.Rosters, league.Sport) : BoxScore(summary.Boxscore, league.Sport),
            Leaders = league.Sport == Sport.Baseball ? [] : Leaders(summary.Leaders, sides),
            Goalies = league.Sport == Sport.Hockey ? Goalies(summary.Boxscore, summary.OnIce, sides) : [],
            TeamStats = TeamStats(summary.Boxscore, league.Sport, sides),
            PlayGroups = league.Sport switch
            {
                Sport.Basketball or Sport.Hockey => PeriodPlays(summary.Plays, league, sides),
                Sport.Baseball => HalfInnings(summary.Plays, sides),
                _ => [],
            },
            Commentary = league.Sport == Sport.Soccer ? Commentary(summary.Commentary) : [],
            Lineups = league.Sport == Sport.Rugby ? Lineups(summary.Rosters) : [],
            Predictor = Predictor(summary.Predictor),
            Standings = league.Sport == Sport.Rugby ? Standings(summary.Standings) : [],
        };
    }

    /// <summary>The game's two sides, for reading a team's abbreviation from the id ESPN gives its plays.</summary>
    private sealed class Sides(List<SummaryCompetitor> competitors)
    {
        public SummaryCompetitor? Home { get; } = competitors.Find(team => team.HomeAway == "home");
        public SummaryCompetitor? Away { get; } = competitors.Find(team => team.HomeAway == "away");

        public string? Abbreviation(string? id) => id is null ? null
            : competitors.Find(team => (team.Team?.Id ?? team.Id) == id || team.Id == id)?.Team?.Abbreviation;

        public string? ByName(string? name) => name is null ? null
            : competitors.Find(team => team.Team?.DisplayName == name)?.Team?.Abbreviation;

        public bool IsHome(string? id) => id is not null && (Home?.Team?.Id ?? Home?.Id) == id;
    }

    /* ───────── Game Leaders ───────── */

    private static List<GameLeaderCategory> Leaders(List<SummaryLeaderTeam>? teams, Sides sides)
    {
        if (teams is not { Count: 2 })
            return [];
        var home = teams.Find(team => sides.IsHome(team.Team?.Id));
        var away = teams.Find(team => team != home);
        if (home is null || away is null)
            return [];
        GameLeader? Leader(SummaryLeaderTeam team, string name) =>
            team.Leaders?.Find(category => category.Name == name)?.Leaders?.FirstOrDefault() is { Athlete: { } athlete } entry
            && (athlete.ShortName ?? athlete.DisplayName) is { Length: > 0 } player
            && (entry.MainStat?.Value ?? entry.DisplayValue) is { Length: > 0 } value
                ? new GameLeader(player, athlete.Position?.Abbreviation, Headshot(athlete), value, entry.MainStat?.Label,
                    entry.MainStat is null ? null : NullIfBlank(entry.Summary))
                : null;
        return (away.Leaders ?? []).Where(category => category.Name is not null && category.DisplayName is not null)
            .Select(category => new GameLeaderCategory(category.DisplayName!, Leader(away, category.Name!), Leader(home, category.Name!)))
            .Where(category => category.Away is not null || category.Home is not null).ToList();
    }

    private static string? Headshot(SummaryAthlete athlete) =>
        EspnAsset(athlete.Headshot?.Href, "a.espncdn.com", "/i/headshots/", ".png", ".jpg", ".jpeg", ".webp");

    /* ───────── Goalies ───────── */

    /// <summary>
    /// Each hockey side's goalie in net, as the feed's players on the ice say, else the last of its goalies the
    /// box score lists with a line (the net emptied, or play over); away first. None for a side with no goalie line.
    /// </summary>
    private static List<GameGoalie> Goalies(SummaryBoxscore? boxscore, List<SummaryOnIce>? onIce, Sides sides)
    {
        var goalies = new List<GameGoalie>();
        foreach (var team in (boxscore?.Players ?? []).OrderBy(team => sides.IsHome(team.Team?.Id) ? 1 : 0))
        {
            var group = team.Statistics?.Find(section => section.Name == "goalies");
            if (team.Team?.Abbreviation is not { Length: > 0 } abbreviation || group?.Labels is not { } labels)
                continue;
            var played = (group.Athletes ?? []).Where(row => row.Athlete?.DisplayName is { Length: > 0 } && row.Stats?.Count == labels.Count).ToList();
            var onIceIds = onIce?.Find(entry => entry.TeamId == team.Team.Id)?.Entries?.Select(entry => entry.AthleteId).ToHashSet() ?? [];
            if ((played.Find(row => onIceIds.Contains(row.Athlete!.Id)) ?? played.LastOrDefault()) is not { } goalie)
                continue;
            string? Stat(string label) => labels.IndexOf(label) is >= 0 and var at ? NullIfBlank(goalie.Stats![at]) : null;
            goalies.Add(new GameGoalie(abbreviation, goalie.Athlete!.DisplayName!, Headshot(goalie.Athlete), Stat("SV"), Stat("SA"), Stat("SV%")));
        }
        return goalies;
    }

    /* ───────── Box Score and Player Stats ───────── */

    private static readonly Dictionary<string, string[]> ColumnOrder = new()
    {
        ["Basketball"] = ["MIN", "PTS", "FG", "3PT", "FT", "REB", "AST", "TO", "STL", "BLK", "OREB", "DREB", "PF", "+/-"],
        ["Hockey"] = ["G", "A", "+/-", "S", "SM", "BS", "PN", "PIM", "HT", "TK", "GV", "SHFT", "TOI", "PPTOI", "SHTOI", "ESTOI", "FW", "FL", "FO%"],
        ["goalies"] = ["SA", "GA", "SV", "SV%", "ESSV", "PPSV", "SHSV", "SOSA", "SOS", "TOI", "PIM"],
        ["batting"] = ["AB", "R", "H", "RBI", "HR", "BB", "K", "AVG", "OBP", "SLG"],
        ["pitching"] = ["IP", "H", "R", "ER", "BB", "K", "HR", "PC-ST", "ERA"],
    };

    private static readonly Dictionary<string, string> GroupNames = new()
    {
        ["passing"] = "Passing", ["rushing"] = "Rushing", ["receiving"] = "Receiving", ["fumbles"] = "Fumbles",
        ["defensive"] = "Defense", ["interceptions"] = "Interceptions", ["kickReturns"] = "Kick Returns",
        ["puntReturns"] = "Punt Returns", ["kicking"] = "Kicking", ["punting"] = "Punting",
        ["forwards"] = "Forwards", ["defenses"] = "Defense", ["goalies"] = "Goalies", ["batting"] = "Hitting", ["pitching"] = "Pitching",
    };

    /// <summary>
    /// Each team's box score: a table a group, its columns in ESPN's page's order, with the team's totals;
    /// basketball's one group as its starters and its bench, a player who didn't play saying why.
    /// </summary>
    private static List<GameStatTeam> BoxScore(SummaryBoxscore? boxscore, Sport sport)
    {
        var teams = new List<GameStatTeam>();
        foreach (var team in boxscore?.Players ?? [])
        {
            if (team.Team?.Abbreviation is not { Length: > 0 } abbreviation)
                continue;
            var sections = new List<GameStatSection>();
            foreach (var group in team.Statistics ?? [])
            {
                var key = group.Name ?? group.Type ?? "";
                if (key == "skaters" || group.Labels is not { Count: > 0 } labels)
                    continue;
                var order = sport switch
                {
                    Sport.Hockey => ColumnOrder[key == "goalies" ? "goalies" : "Hockey"],
                    Sport.Baseball => ColumnOrder.GetValueOrDefault(key),
                    Sport.Basketball => ColumnOrder["Basketball"],
                    _ => null,
                };
                var columns = order?.Where(labels.Contains).ToList() ?? labels;
                List<string> Pick(List<string> values) => values.Count == labels.Count
                    ? columns.Select(column => values[labels.IndexOf(column)]).ToList() : [];
                GameStatPlayer? Player(SummaryStatPlayer row) => row.Athlete?.DisplayName is not { Length: > 0 } name ? null
                    : new GameStatPlayer(row.Athlete.ShortName ?? name, Pick(row.Stats ?? []))
                    {
                        Position = row.Position?.Abbreviation ?? row.Athlete.Position?.Abbreviation,
                        Note = row.Stats is { Count: > 0 } ? null : row.DidNotPlay == true || row.Reason is not null
                            ? $"DNP-{row.Reason ?? ""}".TrimEnd('-') : null,
                    };
                var athletes = group.Athletes ?? [];
                var totals = group.Totals is { Count: > 0 } sum && sum.Count == labels.Count ? Pick(sum) : null;
                if (sport == Sport.Basketball)
                {
                    sections.Add(new GameStatSection("Starters", columns, athletes.Where(row => row.Starter == true).Select(Player).OfType<GameStatPlayer>().ToList()));
                    sections.Add(new GameStatSection("Bench", columns, athletes.Where(row => row.Starter != true).Select(Player).OfType<GameStatPlayer>().ToList()) { Totals = totals });
                    continue;
                }
                var name = GroupNames.GetValueOrDefault(key) ?? group.Text ?? key;
                sections.Add(new GameStatSection(name, columns, athletes.Select(Player).OfType<GameStatPlayer>().ToList()) { Totals = totals });
            }
            if (sections.Count > 0)
                teams.Add(new GameStatTeam(abbreviation, sections));
        }
        return teams;
    }

    private static readonly string[] SoccerKeeperColumns = ["SV", "GA", "YC", "RC"];
    private static readonly string[] SoccerOutfieldColumns = ["G", "A", "SHOT", "SOG", "FC", "FA", "OF", "YC", "RC"];
    private static readonly string[] RugbyColumns = ["PTS", "T", "TA", "CG", "PG", "R", "MR", "CB", "DB", "O", "TC", "TKO", "YC", "RC"];

    /// <summary>
    /// Soccer's and rugby's player stats, from the lineups: soccer's goalkeepers and outfield players who
    /// played, rugby's whole squad by shirt number; only the columns some player has.
    /// </summary>
    private static List<GameStatTeam> RosterStats(List<SummaryRoster>? rosters, Sport sport)
    {
        var teams = new List<GameStatTeam>();
        foreach (var roster in rosters ?? [])
        {
            if (roster.Team?.Abbreviation is not { Length: > 0 } abbreviation || roster.Roster is not { Count: > 0 } players)
                continue;
            GameStatSection Section(string name, IEnumerable<string> wanted, List<SummaryRosterPlayer> rows)
            {
                var columns = wanted.Where(column => players.Any(player => player.Stats?.Any(stat => stat.Abbreviation == column) == true)).ToList();
                return new GameStatSection(name, columns, rows.Where(row => row.Athlete?.DisplayName is { Length: > 0 })
                    .Select(row => new GameStatPlayer(row.Athlete!.DisplayName!,
                        columns.Select(column => row.Stats?.Find(stat => stat.Abbreviation == column)?.DisplayValue ?? (sport == Sport.Soccer ? "0" : "")).ToList())
                    { Position = row.Position?.Abbreviation }).ToList());
            }
            if (sport == Sport.Soccer)
            {
                var played = players.Where(player => player.Starter == true || player.SubbedIn == true).ToList();
                teams.Add(new GameStatTeam(abbreviation, [
                    Section("Goalkeepers", SoccerKeeperColumns, played.Where(player => player.Position?.Abbreviation == "G").ToList()),
                    Section("Outfield Players", SoccerOutfieldColumns, played.Where(player => player.Position?.Abbreviation != "G").ToList())]));
            }
            else
                teams.Add(new GameStatTeam(abbreviation, [Section("Player Stats", RugbyColumns, players.OrderBy(Shirt).ToList())]));
        }
        return teams;
    }

    private static int Shirt(SummaryRosterPlayer player) =>
        int.TryParse(player.Jersey, CultureInfo.InvariantCulture, out var number) ? number : int.MaxValue;

    /* ───────── Team Stats ───────── */

    private static readonly HashSet<string> FootballIndented = ["firstDownsPassing", "firstDownsRushing", "firstDownsPenalty",
        "completionAttempts", "yardsPerPass", "interceptions", "sacksYardsLost", "rushingAttempts", "yardsPerRushAttempt",
        "fumblesLost", "yardsPerPlay", "totalDrives"];

    /// <summary>
    /// Both sides' team stats, a stat a row in ESPN's order: shares (soccer's possession, rugby's territory,
    /// a percentage the feed gives as a fraction) as percentages.
    /// </summary>
    private static List<GameTeamStat> TeamStats(SummaryBoxscore? boxscore, Sport sport, Sides sides)
    {
        var teams = boxscore?.Teams ?? [];
        var home = teams.Find(team => sides.IsHome(team.Team?.Id));
        var away = teams.Find(team => team != home);
        if (home is null || away is null)
            return [];
        if (sport == Sport.Rugby)
        {
            return (away.Statistics ?? []).SelectMany((group, index) => (group.Stats ?? []).Select(stat =>
            {
                var other = home.Statistics?.ElementAtOrDefault(index)?.Stats?.Find(each => each.Name == stat.Name);
                var share = Regex.IsMatch(stat.Name ?? "", "possession|territory|percent", RegexOptions.IgnoreCase);
                string? Shown(SummaryTeamStat? each) => share ? Fraction(each?.Value) ?? each?.DisplayValue : each?.DisplayValue;
                return new GameTeamStat(group.DisplayName, Regex.Replace(stat.DisplayName ?? stat.Name ?? "", "^Pc ", ""), Shown(stat), Shown(other));
            })).ToList();
        }
        return (away.Statistics ?? []).Where(stat => stat.Name is not null && stat.Stats is null).Select(stat =>
        {
            var other = home.Statistics?.Find(each => each.Name == stat.Name);
            var label = stat.Label ?? stat.DisplayName ?? stat.Name!;
            string? Shown(SummaryTeamStat? each) => sport != Sport.Soccer ? each?.DisplayValue
                : stat.Name == "possessionPct" ? each?.DisplayValue is { } value ? $"{value}%" : null
                : Regex.IsMatch(stat.Name + label, "pct|%", RegexOptions.IgnoreCase) ? Fraction(each?.DisplayValue) ?? each?.DisplayValue
                : each?.DisplayValue;
            return new GameTeamStat(null, label, Shown(stat), Shown(other), sport == Sport.Football && FootballIndented.Contains(stat.Name!));
        }).ToList();
    }

    /// <summary>A fraction ("0.4") as a percentage ("40%"); null for anything else.</summary>
    private static string? Fraction(object? value) =>
        double.TryParse(Convert.ToString(value, CultureInfo.InvariantCulture), CultureInfo.InvariantCulture, out var number) && number is >= 0 and <= 1
            ? FormattableString.Invariant($"{Math.Round(number * 100)}%") : null;

    /* ───────── Play-by-Play ───────── */

    private static string Ordinal(int n) => n + (n % 100 is > 10 and < 14 ? "th" : (n % 10) switch { 1 => "st", 2 => "nd", 3 => "rd", _ => "th" });

    /// <summary>Basketball's and hockey's plays, a group a period: hockey's overtime "OT" and shootout "SO", basketball's "OT", "OT2"…</summary>
    private static List<GamePlayGroup> PeriodPlays(List<Play>? plays, League league, Sides sides)
    {
        var hockey = league.Sport == Sport.Hockey;
        string Name(int n) => n <= league.Regulation ? Ordinal(n)
            : hockey ? (n == league.Regulation + 2 ? "SO" : "OT")
            : n == league.Regulation + 1 ? "OT" : $"OT{n - league.Regulation}";
        return (plays ?? []).Where(play => play.Period?.Number is not null && !string.IsNullOrWhiteSpace(play.Text))
            .GroupBy(play => play.Period!.Number!.Value)
            .Select(period => new GamePlayGroup(Name(period.Key), null, null, period.Select(play => new GamePeriodPlay(
                play.Clock?.DisplayValue, play.Text!.Trim(), sides.Abbreviation(play.Team?.Id), play.AwayScore, play.HomeScore,
                play.ScoringPlay == true,
                hockey && play.Type?.PenaltyType is not null ? "Penalty"
                    : hockey && play.Type?.Text is "Shot" or "Missed" or "Blocked" or "Goal" ? "Shot" : null)).ToList()))
            .ToList();
    }

    /// <summary>Baseball's plays, a group a half-inning: who's batting, who's pitching to them, and each at-bat's result.</summary>
    private static List<GamePlayGroup> HalfInnings(List<Play>? plays, Sides sides)
    {
        var groups = new List<(string Key, string Label, string? Team, string? Fielding, string? Pitcher, List<GamePeriodPlay> Plays)>();
        foreach (var play in plays ?? [])
        {
            if (play.Period is not { Type: "Top" or "Bottom", Number: { } inning } period)
                continue;
            var key = $"{period.Type}{inning}";
            if (groups.Count == 0 || groups[^1].Key != key)
            {
                var top = period.Type == "Top";
                var (batting, fielding) = top ? (sides.Away, sides.Home) : (sides.Home, sides.Away);
                groups.Add((key, $"{period.Type} {Ordinal(inning)}", batting?.Team?.Abbreviation, fielding?.Team?.Abbreviation, null, []));
            }
            var group = groups[^1];
            if (play.Type?.Type == "start-batterpitcher" && group.Pitcher is null && play.Text?.Split(" pitches to ")[0] is { Length: > 0 } pitcher)
                groups[^1] = group with { Pitcher = pitcher };
            if ((play.Type?.Type == "play-result" || play.SummaryType == "N") && !string.IsNullOrWhiteSpace(play.Text))
                group.Plays.Add(new GamePeriodPlay(null, play.Text.Trim(), group.Team, play.AwayScore, play.HomeScore, play.ScoringPlay == true));
        }
        return groups.Where(group => group.Plays.Count > 0).Select(group => new GamePlayGroup(group.Label, group.Team,
            group.Pitcher is null ? null : $"{group.Pitcher} pitching for {group.Fielding}", group.Plays)).ToList();
    }

    /* ───────── Commentary, lineups, the predictor and the table ───────── */

    private static List<GameCommentary> Commentary(List<SummaryCommentary>? commentary) =>
        (commentary ?? []).Where(line => !string.IsNullOrWhiteSpace(line.Text)).Select(line => new GameCommentary(
            NullIfBlank(line.Time?.DisplayValue), line.Text!.Trim(), line.Play?.Type?.Text switch
            {
                { } kind when Regex.IsMatch(kind, "goal", RegexOptions.IgnoreCase) => "Goal",
                { } kind when Regex.IsMatch(kind, "card", RegexOptions.IgnoreCase) => "Card",
                { } kind when Regex.IsMatch(kind, "substitution", RegexOptions.IgnoreCase) => "Substitution",
                { } kind when Regex.IsMatch(kind, "penalty", RegexOptions.IgnoreCase) => "Penalty",
                _ => null,
            })).ToList();

    /// <summary>Rugby's lineups by shirt number, 1 to 15 starting.</summary>
    private static List<GameLineup> Lineups(List<SummaryRoster>? rosters) =>
        (rosters ?? []).Where(roster => roster.Team?.Abbreviation is { Length: > 0 } && roster.Roster is { Count: > 0 })
            .Select(roster => new GameLineup(roster.Team!.Abbreviation!, roster.Roster!.Where(player => player.Athlete?.DisplayName is { Length: > 0 })
                .OrderBy(Shirt).Select(player => new GameLineupPlayer(player.Jersey, player.Athlete!.DisplayName!, player.Position?.Abbreviation,
                    Shirt(player) <= 15)).ToList()))
            .ToList();

    private static GamePredictor? Predictor(SummaryPredictor? predictor) =>
        double.TryParse(predictor?.AwayTeam?.GameProjection, CultureInfo.InvariantCulture, out var away)
        && double.TryParse(predictor?.HomeTeam?.GameProjection, CultureInfo.InvariantCulture, out var home)
            ? new GamePredictor(away, home) : null;

    private static readonly string[] RugbyTableColumns = ["GP", "W", "D", "L", "PD", "BP", "P"];

    /// <summary>Rugby's table, its groups as ESPN nests them, with the columns its page shows that the feed gives.</summary>
    private static List<GameStandings> Standings(SummaryStandings? standings)
    {
        var groups = (standings?.Groups ?? []).Concat(standings?.Children ?? []);
        return groups.Select(group =>
        {
            var entries = group.Standings?.Entries ?? [];
            var columns = RugbyTableColumns.Where(column => entries.Any(entry => entry.Stats?.Any(stat => stat.Abbreviation == column) == true)).ToList();
            return new GameStandings(group.Header ?? group.Name ?? standings?.Name ?? "Table", columns, entries
                .Select(entry => (Team: entry.Team?.DisplayName, entry.Stats))
                .Where(entry => entry.Team is { Length: > 0 })
                .Select(entry => new GameStandingsRow(entry.Team!, columns.Select(column =>
                    entry.Stats?.Find(stat => stat.Abbreviation == column)?.DisplayValue ?? "").ToList())).ToList());
        }).Where(table => table.Rows.Count > 0).ToList();
    }

    private sealed record SummaryAthlete(string? DisplayName, string? ShortName, SummaryHref? Headshot, SummaryPosition? Position, string? Id = null);
    private sealed record SummaryHref(string? Href);
    private sealed record SummaryPosition(string? Abbreviation);
    private sealed record SummaryLeaderTeam(Team? Team, List<SummaryLeaderCategory>? Leaders);
    private sealed record SummaryLeaderCategory(string? Name, string? DisplayName, List<SummaryLeader>? Leaders);
    private sealed record SummaryLeader(string? DisplayValue, SummaryAthlete? Athlete, SummaryMainStat? MainStat, string? Summary);
    private sealed record SummaryMainStat(string? Value, string? Label);
    private sealed record SummaryTeamStats(Team? Team, List<SummaryTeamStat>? Statistics);
    // Rugby's are groups (DisplayName "General") of stats; everyone else's are the stats themselves.
    private sealed record SummaryTeamStat(string? Name, string? DisplayName, string? Label, string? DisplayValue, object? Value,
        List<SummaryTeamStat>? Stats);
    private sealed record SummaryCommentary(Clock? Time, string? Text, SummaryCommentaryPlay? Play);
    private sealed record SummaryCommentaryPlay(DetailType? Type);
    private sealed record SummaryRoster(Team? Team, List<SummaryRosterPlayer>? Roster);
    private sealed record SummaryRosterPlayer(string? Jersey, bool? Starter, bool? SubbedIn, SummaryAthlete? Athlete,
        SummaryPosition? Position, List<SummaryRosterStat>? Stats);
    private sealed record SummaryRosterStat(string? Abbreviation, string? DisplayValue);
    private sealed record SummaryPredictor(SummaryProjection? HomeTeam, SummaryProjection? AwayTeam);
    private sealed record SummaryProjection(string? GameProjection);
    private sealed record SummaryStandings(string? Name, List<SummaryStandingsGroup>? Groups, List<SummaryStandingsGroup>? Children);
    private sealed record SummaryStandingsGroup(string? Header, string? Name, SummaryStandingsTable? Standings);
    private sealed record SummaryStandingsTable(List<SummaryStandingsEntry>? Entries);
    // A table's team is its name alone in some leagues' summaries, an object in others'.
    private sealed record SummaryStandingsEntry([property: System.Text.Json.Serialization.JsonConverter(typeof(StandingsTeamConverter))] Team? Team,
        List<SummaryRosterStat>? Stats);

    private sealed class StandingsTeamConverter : System.Text.Json.Serialization.JsonConverter<Team?>
    {
        public override Team? Read(ref System.Text.Json.Utf8JsonReader reader, Type typeToConvert, System.Text.Json.JsonSerializerOptions options)
        {
            if (reader.TokenType == System.Text.Json.JsonTokenType.String)
                return new Team(null, null, reader.GetString(), null);
            using var document = System.Text.Json.JsonDocument.ParseValue(ref reader);
            return System.Text.Json.JsonSerializer.Deserialize<Team>(document.RootElement, options);
        }

        public override void Write(System.Text.Json.Utf8JsonWriter writer, Team? value, System.Text.Json.JsonSerializerOptions options) =>
            throw new NotSupportedException();
    }
}
