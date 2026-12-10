using System.Globalization;

namespace ScoreMap.Server.Sports.Shared;

/// <summary>How a box score column's made-up value is written, and whether it grows through the game.</summary>
internal enum BoxScoreShape
{
    /// <summary>A count that grows through the game.</summary>
    Count,

    /// <summary>Made of attempted ("7/12"), growing through the game; "-" between them unless the label has "/".</summary>
    Made,

    /// <summary>Thrown and of them good, as baseball's pitches and strikes ("87-56"), growing through the game.</summary>
    Thrown,

    /// <summary>Innings pitched, whole and thirds as baseball writes them ("5.1", "6.2"), growing through the game.</summary>
    Innings,

    /// <summary>A rate with one decimal ("142.5"), not growing.</summary>
    Rate,

    /// <summary>An earned run average, to two decimals ("3.45"), not growing.</summary>
    EarnedRunAverage,

    Percent,

    /// <summary>A rate to three decimals, written as ESPN writes a save percentage (".912").</summary>
    Fraction,
}

/// <summary>A box score column: its label, the range its made-up value is picked from, and how it's written.</summary>
internal sealed record BoxScoreColumn(string Label, double Min, double Max, BoxScoreShape Shape = BoxScoreShape.Count)
{
    /// <summary>A player's value in this column, <paramref name="progress"/> through the game (0 to 1).</summary>
    internal string Value(Random random, double progress)
    {
        var value = Min + random.NextDouble() * (Max - Min);
        switch (Shape)
        {
            case BoxScoreShape.Made:
                var attempted = (int)Math.Round(value * progress);
                var made = (int)Math.Round(attempted * (0.4 + random.NextDouble() * 0.35));
                return $"{made}{(Label.Contains('/') ? "/" : "-")}{attempted}";
            case BoxScoreShape.Thrown:
                var thrown = (int)Math.Round(value * progress);
                return $"{thrown}-{(int)Math.Round(thrown * (0.58 + random.NextDouble() * 0.1))}";
            case BoxScoreShape.Innings:
                var outs = (int)Math.Round(value * progress * 3);
                return $"{outs / 3}.{outs % 3}";
            case BoxScoreShape.Rate:
                return value.ToString("0.0", CultureInfo.InvariantCulture);
            case BoxScoreShape.EarnedRunAverage:
                return value.ToString("0.00", CultureInfo.InvariantCulture);
            case BoxScoreShape.Count when Min < 0:
                // A plus-minus, which isn't a count, so doesn't grow.
                var plusMinus = (int)Math.Floor(value);
                return plusMinus > 0 ? $"+{ScenarioFabrication.Text(plusMinus)}" : ScenarioFabrication.Text(plusMinus);
            case BoxScoreShape.Percent:
                return $"{(int)value}%";
            case BoxScoreShape.Fraction:
                return value.ToString(".000", CultureInfo.InvariantCulture);
            default:
                return ((int)Math.Round(value * progress)).ToString(CultureInfo.InvariantCulture);
        }
    }
}

/// <summary>A table of a team's players in its box score: its name, its players' positions (one each), and its columns.</summary>
internal sealed record BoxScoreSection(string Name, string[] Positions, params BoxScoreColumn[] Columns)
{
    public int Players => Positions.Length;

    /// <summary>The positions of a table of <paramref name="count"/> players that lists none.</summary>
    internal static string[] NoPositions(int count) => new string[count];
}

/// <summary>
/// A Game Leaders category, led by the player with the most in <see cref="Column"/> of the box score (of
/// its section <see cref="Section"/>, or any), with the columns <see cref="Summary"/> beside it.
/// </summary>
internal sealed record LeaderCategory(string Name, string? Section, string Column, params string[] Summary);

/// <summary>How a team stat's made-up value is written.</summary>
internal enum TeamStatShape { Count, Made, Percent, Share, Time }

/// <summary>A team stat: its label, the range its made-up value is picked from, how it's written, and where it's listed.</summary>
internal sealed record TeamStat(string Label, double Min, double Max, TeamStatShape Shape = TeamStatShape.Count, bool Indent = false,
    string? Group = null);
