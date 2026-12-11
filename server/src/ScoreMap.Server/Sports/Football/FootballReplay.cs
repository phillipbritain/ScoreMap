using System.Globalization;
using ScoreMap.Server.GameFeed;
using ScoreMap.Server.Games;
using ScoreMap.Server.Sports.Shared;
using static ScoreMap.Server.Sports.Shared.ScenarioFabrication;

namespace ScoreMap.Server.Sports;

/// <summary>Replays the same made-up drives, play by play, up to the event clock or the welcome tour's play count.</summary>
internal sealed record FootballReplay(List<GameDrive> Drives, ProviderSituation? Situation)
{
    private const int SecondsPerPlay = 25;

    // A team's players in its plays: its quarterback, running backs and receivers, as its stats list them
    // in the box score, then its kicker, who also punts.
    private const int Quarterback = 0;
    private const int FirstRunningBack = 1;
    private const int FirstReceiver = 4;
    internal const int Kicker = 8;

    private static readonly string[] RunGaps = ["left end", "left tackle", "left guard", "up the middle", "right guard", "right tackle", "right end"];
    private static readonly string[] PassSides = ["left", "middle", "right"];
    private static readonly string[] PassDirections = [.. PassSides.Select(side => $"short {side}"), .. PassSides.Select(side => $"deep {side}")];

    internal static FootballReplay At(League league, ProviderGame game, int? tourPlays = null)
    {
        var length = (league.PeriodClockMinutes ?? 15) * 60;
        var (period, left) = FootballScoring.Position(league, game);
        // The welcome tour sends its own play count after the starting position, without a clock.
        var elapsed = length - left + Math.Clamp(tourPlays ?? 0, 0, 500) * SecondsPerPlay;
        while (elapsed >= length && tourPlays > 0)
        {
            period++;
            elapsed -= length;
        }

        var scores = FootballScoring.For(league, game);
        var replay = new DrivesInPlay(league, game);
        var nextScore = 0;
        for (var quarter = 1; quarter <= period; quarter++)
        {
            var until = quarter < period ? 0 : length - elapsed;
            // Merge regular snaps with scoring plays at their actual clocks, including two at one clock.
            for (var snap = length; snap > 0 && snap >= until; snap -= SecondsPerPlay)
            {
                replay.Snap(When(league, quarter, FootballScoring.Clock(snap)));
                var nextSnap = Math.Max(until, snap - SecondsPerPlay);
                while (nextScore < scores.Count && scores[nextScore].Period == quarter)
                {
                    var score = scores[nextScore];
                    if (score.SecondsLeft < nextSnap)
                        break;
                    replay.Score(score);
                    nextScore++;
                }
            }
            var final = quarter == period && game.Status == ProviderStatus.Final;
            var half = quarter % Math.Max(1, league.Regulation / 2) == 0
                && (quarter < period || (game.Phase == ProviderPeriodPhase.Break && until == 0));
            if (final || half)
                replay.Close(final ? "End of Game" : "End of Half");
        }

        var situation = replay.Situation;
        if (game.Status == ProviderStatus.InProgress && game.Phase == ProviderPeriodPhase.Playing
            && tourPlays is null && scores.LastOrDefault() is { Points: 7 } touchdown
            && touchdown.Period == period && touchdown.SecondsLeft / 60 == left / 60)
            situation = new ProviderSituation($"{replay.KickerFor(touchdown.Home)} extra point is GOOD.");
        return new(replay.Drives, situation);
    }

    private static string? When(League league, int period, string clock) =>
        SportRules.For(league.Sport).When(new ProviderScoringPlay("", "", period, clock), league);

    private sealed class DrivesInPlay(League league, ProviderGame game)
    {
        private readonly ProviderSides _sides = game.Sides();
        private readonly List<string> _homePlayers = Players(league, game.Sides().Home);
        private readonly List<string> _awayPlayers = Players(league, game.Sides().Away);
        private bool _home = Seeded(game.Id, "first drive").Next(2) == 0;
        private Drive? _drive;
        private readonly List<GameDrive> _closed = [];
        internal List<GameDrive> Drives => _drive is null ? _closed : [.. _closed, _drive.AsDrive(null)];
        internal ProviderSituation? Situation => _drive?.Situation;
        internal string KickerFor(bool home) => (home ? _homePlayers : _awayPlayers)[Kicker];

        private static List<string> Players(League league, ProviderTeam team) =>
            Roster(league, team.FullName, Kicker + 1).Select(Short).ToList();

        private Drive Current => _drive ??= new Drive(game.Id, _closed.Count, _sides, _home, _home ? _homePlayers : _awayPlayers);

        internal void Snap(string? when)
        {
            if (Current.Snap(when) is { } outcome)
            {
                Close(outcome);
                Current.Gain(when);
            }
        }

        internal void Score(FootballScore score)
        {
            var when = SportRules.For(league.Sport).When(score.Play, league);
            if (_home != score.Home)
            {
                Current.Fumble(when);
                Close("Fumble");
            }
            Current.Score(score, when);
            Close(score.Outcome);
            // A Live event always has a current drive, even at the clock of a change of possession.
            Current.Gain(when);
        }

        internal void Close(string outcome)
        {
            _closed.Add(Current.AsDrive(outcome));
            _home = !_home;
            _drive = null;
        }
    }

    private sealed class Drive
    {
        private readonly Random _random;
        private readonly Random _words;
        private readonly List<string> _players;
        private readonly ProviderSides _sides;
        private readonly bool _home;
        private readonly int _start;
        private int _ball;
        private int _firstDown;
        private int _down = 1;
        private readonly List<GameDrivePlay> _plays = [];

        internal Drive(string gameId, int number, ProviderSides sides, bool home, List<string> players)
        {
            _random = Seeded(gameId, $"drive {number}");
            _words = Seeded(gameId, $"drive {number} plays");
            (_sides, _home, _players) = (sides, home, players);
            _start = _ball = _random.Next(18, 36);
            _firstDown = _start + 10;
        }

        private string Team => (_home ? _sides.Home : _sides.Away).Abbreviation;
        private string Label(int yard) => GameDrive.YardLabel(_home ? 100 - yard : yard, _sides.Away.Abbreviation, _sides.Home.Abbreviation);
        private string Down => $"{Ordinal(_down)} & {(_firstDown == 100 ? "Goal" : (_firstDown - _ball).ToString(CultureInfo.InvariantCulture))} at {Label(_ball)}";
        internal ProviderSituation Situation => new(_plays[^1].Text, Down, Team);

        internal string? Snap(string? when)
        {
            if (_down == 4)
            {
                _plays.Add(new($"{_players[Kicker]} punts {_words.Next(38, 56)} yards.", when, Down, 0, false, false));
                return "Punt";
            }
            if (_plays.Count >= 2 && _random.Next(24) == 0)
            {
                _plays.Add(new($"{_players[Quarterback]} pass {Pick(_words, PassDirections)} intended for {Receiver(_words, _players)} INTERCEPTED.",
                    when, Down, 0, false, true));
                return "Interception";
            }
            Gain(when);
            return null;
        }

        internal void Gain(string? when)
        {
            var down = Down;
            var from = _ball;
            // Only a scored play can cross the goal line.
            _ball = Math.Min(99, _ball + _random.Next(1, 16));
            _plays.Add(new(GainText(_words, _players, _ball - from, Label(_ball)), when, down, _ball - from, false, false));
            if (_ball >= _firstDown)
            {
                _down = 1;
                _firstDown = Math.Min(100, _ball + 10);
            }
            else
                _down++;
        }

        internal void Fumble(string? when) =>
            _plays.Add(new($"{_players[FirstRunningBack]} fumbles. Recovered by the defense.", when, Down, 0, false, true));

        internal void Score(FootballScore score, string? when)
        {
            var down = Down;
            var yards = score.Outcome == "Touchdown" ? 100 - _ball : 0;
            _ball += yards;
            _plays.Add(new(score.Text, when, down, yards, true, false));
        }

        internal GameDrive AsDrive(string? outcome)
        {
            var seconds = _plays.Count * SecondsPerPlay;
            return new(Team, outcome, _plays[^1].Scored, _plays.Count, _ball - _start, FootballScoring.Clock(seconds),
                Label(_start), Label(_ball), _plays);
        }
    }

    /// <summary>A run or a completed pass gaining <paramref name="yards"/>, to <paramref name="spot"/>.</summary>
    private static string GainText(Random words, List<string> players, int yards, string spot)
    {
        var play = words.Next(2) == 0
            ? $"{players[FirstRunningBack + words.Next(3)]} {Pick(words, RunGaps)}"
            : $"{players[Quarterback]} pass {(yards >= 12 ? "deep" : "short")} {Pick(words, PassSides)} to {Receiver(words, players)}";
        var gain = yards == 1 ? "1 yard" : $"{yards} yards";
        return $"{play} to {spot} for {gain}.";
    }

    private static string Receiver(Random words, List<string> players) => players[FirstReceiver + words.Next(4)];

    /// <summary>A player's name as ESPN's plays write it: "C.Stroud".</summary>
    private static string Short(string name) =>
        name.IndexOf(' ', StringComparison.Ordinal) is var space and > 0 ? $"{name[0]}.{name[(space + 1)..]}" : name;
}
