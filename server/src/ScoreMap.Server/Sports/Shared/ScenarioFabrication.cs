using System.Globalization;
using ScoreMap.Server.Scenarios;
using ScoreMap.Server.Games;

namespace ScoreMap.Server.Sports.Shared;

internal static class ScenarioFabrication
{
    private static readonly string[] FirstNames =
    [
        "Alex", "Jordan", "Marcus", "Tyler", "Chris", "Jamal", "Luis", "Mateo", "Ryan", "Kevin", "Andre", "Sam",
        "Nico", "Darius", "Owen", "Ethan", "Leo", "Isaac", "Theo", "Miles", "Caleb", "Hugo", "Felix", "Jonah",
    ];

    private static readonly string[] LastNames =
    [
        "Carter", "Reyes", "Okafor", "Lindqvist", "Brooks", "Nakamura", "Silva", "Dubois", "Kowalski", "Hayes",
        "Mensah", "Fischer", "Moreno", "Walsh", "Petrov", "Bennett", "Adeyemi", "Larsen", "Costa", "Murphy",
        "Novak", "Ortiz", "Grant", "Haddad",
    ];

    internal static string Player(Random random) => $"{Pick(random, FirstNames)} {Pick(random, LastNames)}";

    internal static List<string> Roster(League league, string team, int count)
    {
        var random = Seeded(league.Key, $"{team} roster");
        var names = new List<string>();
        while (names.Count < count)
        {
            var name = Player(random);
            if (!names.Contains(name))
                names.Add(name);
        }
        return names;
    }

    internal static string Pick(Random random, params string[] choices) => choices[random.Next(choices.Length)];

    internal static Random Seeded(string a, string b) => new(Scenario.StableSeed($"{a}\u0001{b}"));

    internal static string Ordinal(int n) => n switch { 1 => "1st", 2 => "2nd", 3 => "3rd", _ => $"{n}th" };

    internal static int OneOf(Random random, params int[] choices) => choices[random.Next(choices.Length)];

    internal static string Text(int value) => value.ToString(CultureInfo.InvariantCulture);
}
