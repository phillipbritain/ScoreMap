// Makes the checked-in scenario team list (ADR-0009): asks ESPN's teams endpoint for each league in
// server/src/ScoreMap.Server/appsettings.json and writes their teams to scenario-teams.json beside it,
// each with its name, abbreviation, logo (the one for dark backgrounds where a real game's would be), location and nickname as ESPN gives them (the nickname its full
// name where ESPN gives none, as its scoreboard does for the Six Nations). Run it when a league's teams change
// (a new season's Champions League clubs, an expansion team) or a league is configured, then check
// the file in:
//
//     dotnet run scripts/update-scenario-teams.cs
//
// The NCAA leagues other than hockey have hundreds of teams, so they keep only the schools in ncaaSchools; NCAA Baseball
// and NCAA Softball also leave out those with no varsity team in the sport. ESPN has no teams endpoint for cricket, so a cricket
// league's teams are those in its games this year, or last year's before this year's season starts. The file is written only once every league is
// fetched, so a failed run leaves it as it was. Tennis, racing, golf and MMA don't use team lists and are skipped.
// Exits with 1 if a league has no teams, a school isn't found or ESPN fails.
#:property PublishAot=false

using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Nodes;

var serverProject = Path.GetFullPath(Path.Combine(AppContext.GetData("EntryPointFileDirectoryPath") as string
    ?? throw new InvalidOperationException("Run with `dotnet run scripts/update-scenario-teams.cs`"),
    "..", "server", "src", "ScoreMap.Server"));

// The Power 4 conferences' schools, and Notre Dame, by the location ESPN gives them.
string[] ncaaSchools =
[
    "Boston College", "California", "Clemson", "Duke", "Florida State", "Georgia Tech", "Louisville", "Miami",
    "NC State", "North Carolina", "Pittsburgh", "SMU", "Stanford", "Syracuse", "Virginia", "Virginia Tech", "Wake Forest",
    "Illinois", "Indiana", "Iowa", "Maryland", "Michigan", "Michigan State", "Minnesota", "Nebraska", "Northwestern",
    "Ohio State", "Oregon", "Penn State", "Purdue", "Rutgers", "UCLA", "USC", "Washington", "Wisconsin",
    "Arizona", "Arizona State", "Baylor", "BYU", "Cincinnati", "Colorado", "Houston", "Iowa State", "Kansas",
    "Kansas State", "Oklahoma State", "TCU", "Texas Tech", "UCF", "Utah", "West Virginia",
    "Alabama", "Arkansas", "Auburn", "Florida", "Georgia", "Kentucky", "LSU", "Mississippi State", "Missouri",
    "Oklahoma", "Ole Miss", "South Carolina", "Tennessee", "Texas", "Texas A&M", "Vanderbilt",
    "Notre Dame",
];
// Schools above with no varsity baseball team, though ESPN lists one.
string[] noBaseball = ["Colorado", "Iowa State", "SMU", "Syracuse", "Wisconsin"];
// Schools above with no varsity softball team (none in ESPN's 2026 games), though ESPN lists one.
string[] noSoftball = ["Cincinnati", "Colorado", "Kansas State", "Miami", "SMU", "TCU", "USC", "Vanderbilt", "Wake Forest", "West Virginia"];

var leagues = JsonNode.Parse(File.ReadAllText(Path.Combine(serverProject, "appsettings.json")))!["Leagues"]!.AsArray()
    .Where(league => (string?)league!["Sport"] is not ("Tennis" or "Racing" or "Golf" or "MMA"))
    .Select(league => (Name: (string)league!["Name"]!, Key: (string)league["Key"]!))
    .ToList();

using var http = new HttpClient { Timeout = TimeSpan.FromSeconds(30) };
var list = new JsonObject();
var problems = new List<string>();
foreach (var (name, key) in leagues)
{
    // The key's query (such as "?groups=50") picks a scoreboard's games, not a league's teams.
    var path = $"https://site.api.espn.com/apis/site/v2/sports/{key.Split('?')[0]}";
    var cricket = key.StartsWith("cricket/", StringComparison.Ordinal);
    string[] urls = cricket
        ? [.. new[] { DateTime.UtcNow.Year, DateTime.UtcNow.Year - 1 }.Select(year => $"{path}/scoreboard?dates={year}&limit=500")]
        : [$"{path}/teams?limit=1000"];
    List<JsonNode> teams = [];
    foreach (var url in urls)
    {
        JsonNode response;
        try
        {
            response = JsonNode.Parse(await http.GetStringAsync(url))!;
        }
        catch (Exception e) when (e is HttpRequestException or TaskCanceledException or JsonException)
        {
            Console.WriteLine($"FAILED: {name} ({url}): {e.GetType().Name}: {e.Message}");
            return 1;
        }
        teams = cricket
            ? [.. response["events"]!.AsArray()
                .SelectMany(e => e!["competitions"]![0]!["competitors"]!.AsArray())
                .Select(competitor => competitor!["team"]!)
                .DistinctBy(team => (string?)team["id"])
                // Shaped as the teams endpoint gives a team.
                .Select(team => (JsonNode)new JsonObject
                {
                    ["displayName"] = (string?)team["displayName"],
                    ["abbreviation"] = (string?)team["abbreviation"],
                    ["location"] = (string?)team["location"],
                    ["name"] = (string?)team["name"],
                    ["logos"] = new JsonArray(
                        new JsonObject { ["href"] = (string?)team["logo"] },
                        new JsonObject { ["href"] = (string?)team["logoDark"], ["rel"] = new JsonArray("dark") }),
                })]
            : [.. response["sports"]![0]!["leagues"]![0]!["teams"]!.AsArray()
                .Select(entry => entry!["team"]!)
                .Where(team => team["isActive"]?.GetValue<bool>() != false)];
        if (teams.Count > 0)
            break;
    }

    // Hockey's teams endpoint includes defunct and lower-division teams as active.
    // Keep teams also appearing on the Division I scoreboard; the intersection leaves
    // out exhibition opponents which have no listing in the league's teams endpoint.
    if (key == "hockey/mens-college-hockey")
    {
        var scoreboard = JsonNode.Parse(await http.GetStringAsync($"{path}/scoreboard?dates={DateTime.UtcNow.Year}&limit=1000"))!;
        var playing = scoreboard["events"]!.AsArray()
            .SelectMany(game => game!["competitions"]![0]!["competitors"]!.AsArray())
            .Select(side => (string)side!["id"]!)
            .ToHashSet();
        teams = teams.Where(team => playing.Contains((string)team["id"]!)).ToList();
    }

    if (name.StartsWith("NCAA", StringComparison.Ordinal) && key != "hockey/mens-college-hockey")
    {
        var schools = name switch
        {
            "NCAA Baseball" => ncaaSchools.Except(noBaseball),
            "NCAA Softball" => ncaaSchools.Except(noSoftball),
            _ => ncaaSchools,
        };
        var picked = new List<JsonNode>();
        foreach (var school in schools)
        {
            // ESPN sometimes lists a school twice under different ids (Clemson's softball team); keep one when the
            // listings match in every field written to the file.
            var found = teams.Where(team => (string?)team["location"] == school)
                .DistinctBy(team => ((string?)team["displayName"], (string?)team["abbreviation"], Logo(team, key)))
                .ToList();
            if (found.Count == 1)
                picked.Add(found[0]);
            else
                problems.Add($"{name}: {found.Count} teams at \"{school}\"");
        }
        teams = picked;
    }

    if (teams.Count == 0)
        problems.Add($"{name}: no teams found");

    list[name] = new JsonArray(teams
        .Select(team =>
            new JsonObject
            {
                ["name"] = (string)team["displayName"]!,
                ["abbreviation"] = (string?)team["abbreviation"],
                ["logoUrl"] = Logo(team, key),
                ["location"] = (string?)team["location"],
                ["nickname"] = (string?)team["name"] ?? (string)team["displayName"]!,
            })
        .OrderBy(team => (string)team["name"]!, StringComparer.Ordinal)
        .ToArray<JsonNode?>());
    Console.WriteLine($"{name}: {teams.Count} teams");
}

foreach (var problem in problems)
    Console.WriteLine($"NOT FOUND: {problem}");
if (problems.Count > 0)
    return 1;

// Unescaped, so names with accents (Atlético Madrid) stay readable in the checked-in file.
var json = new JsonSerializerOptions { WriteIndented = true, Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping };
File.WriteAllText(Path.Combine(serverProject, "scenario-teams.json"), list.ToJsonString(json));
Console.WriteLine("Wrote scenario-teams.json.");
return 0;

// The logo a real game of the league shows: the one for dark backgrounds where its scoreboard gives one
// (logoDark: the US leagues, not soccer, cricket or rugby), else its usual one.
static string? Logo(JsonNode team, string key)
{
    var logos = team["logos"]?.AsArray().Where(logo => !string.IsNullOrEmpty((string?)logo?["href"])).ToList() ?? [];
    var dark = logos.FirstOrDefault(logo => logo!["rel"]?.AsArray().Any(rel => (string?)rel == "dark") == true
        && logo["rel"]!.AsArray().All(rel => (string?)rel != "scoreboard"));
    var darkLogoSports = new[] { "football", "basketball", "hockey", "baseball" };
    return (string?)(darkLogoSports.Contains(key.Split('/')[0]) && dark is not null ? dark : logos.FirstOrDefault())?["href"];
}
