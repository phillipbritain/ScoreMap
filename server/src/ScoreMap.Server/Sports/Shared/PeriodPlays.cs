using ScoreMap.Server.GameFeed;
using ScoreMap.Server.Games;
using ScoreMap.Server.Sports.Shared;
using static ScoreMap.Server.Sports.Shared.ScenarioFabrication;

namespace ScoreMap.Server.Sports;

/// <summary>
/// How a sport's Play-by-Play goes by period (basketball's, hockey's): its periods' length where the league
/// gives none, the plays made up in a period besides its scores, what kind of play a score is, a play made up
/// for a player against another, and the name of a period after regulation.
/// </summary>
internal sealed record PeriodPlayStyle(int PeriodMinutes, int FillerPlays, string? ScoreKind,
    Func<string, string, Random, (string Text, string? Kind)> FillerPlay, Func<int, int, string> OvertimeName);

internal abstract partial class SportScenario
{
    /// <summary>
    /// A group of plays a period played: its scores, with plays made up around them up to the clock, each
    /// with the score at the time.
    /// </summary>
    protected List<GamePlayGroup> PeriodPlays(ProviderGame game, ProviderSides sides, int periods, List<ScoredPlay> scored, PeriodPlayStyle style)
    {
        var seconds = (League.PeriodClockMinutes ?? style.PeriodMinutes) * 60;
        var (homeScore, awayScore) = (0, 0);
        var groups = new List<GamePlayGroup>();
        for (var period = 1; period <= periods; period++)
        {
            var limit = period == periods && game.Status != ProviderStatus.Final ? ElapsedNow(game) ?? 1 : 1;
            var random = Seeded(game.Id, $"plays {period}");
            var filler = Enumerable.Range(0, (int)Math.Round(style.FillerPlays * limit)).Select(index =>
            {
                var home = random.Next(2) == 0;
                var team = home ? sides.Home : sides.Away;
                // Any other player in it (a hit's, a steal's) is from the other side.
                var roster = Roster(League, team.FullName, 9);
                var player = roster[random.Next(roster.Count)];
                var others = Roster(League, (home ? sides.Away : sides.Home).FullName, 9);
                var other = others[random.Next(others.Count)];
                var (text, kind) = style.FillerPlay(player, other, random);
                return (Elapsed: random.NextDouble() * limit, Home: home, Team: team.Abbreviation, Text: text, Kind: kind, Score: (ScoredPlay?)null);
            });
            var scores = scored.Where(play => play.Period == period)
                .Select(play => (play.Elapsed, play.Home, play.Team, play.Text, Kind: style.ScoreKind, Score: (ScoredPlay?)play));
            var plays = new List<GamePeriodPlay>();
            foreach (var play in filler.Concat(scores).OrderBy(play => play.Elapsed))
            {
                if (play.Score is { } score)
                    (homeScore, awayScore) = (score.HomeScore, score.AwayScore);
                var left = (int)Math.Round((1 - play.Elapsed) * seconds);
                plays.Add(new GamePeriodPlay(play.Score?.Clock ?? $"{left / 60}:{left % 60:00}", play.Text, play.Team, awayScore, homeScore,
                    play.Score is not null, play.Kind));
            }
            var name = period <= League.Regulation ? ClockFormat.Ordinal(period) : style.OvertimeName(period, League.Regulation);
            groups.Add(new GamePlayGroup(name, null, null, plays));
        }
        return groups;
    }
}
