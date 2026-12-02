using ScoreMap.Server.Scenarios;

namespace ScoreMap.Server.Live;

/// <summary>
/// Which running game board a request is for: the demo board's with <c>demo=true</c> (ADR-0019), else the
/// real one (or, in a scenario, the scenario's).
/// </summary>
public sealed class GameBoards(RunningGameBoard board, DemoBoard demos)
{
    /// <summary>The demo board when <paramref name="demo"/>, or null while it isn't running; else the running game board.</summary>
    public RunningGameBoard? For(bool demo) => demo ? demos.Running : board;
}
