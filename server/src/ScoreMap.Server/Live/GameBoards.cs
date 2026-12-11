using ScoreMap.Server.Games;
using ScoreMap.Server.Scenarios;

namespace ScoreMap.Server.Live;

/// <summary>
/// Which running game board a viewer or request is for: the demo board with <c>demo=true</c> (ADR-0019),
/// else the real one (or, locally, the pill's scenario). Owns board lookup, hub join/leave routing, and
/// the configured leagues so callers never inject both <see cref="RunningGameBoard"/> and <see cref="DemoBoard"/>.
/// </summary>
public sealed class GameBoards(RunningGameBoard board, DemoBoard demos)
{
    /// <summary>The leagues configured on the server.</summary>
    public IReadOnlyList<League> Leagues => board.Leagues;

    /// <summary>The demo board when <paramref name="demo"/>, or null while it isn't running; else the running game board.</summary>
    public RunningGameBoard? For(bool demo) => demo ? demos.Running : board;

    /// <summary>Returns the board (and any local slow-start delay) for a hub viewer connecting to live or a demo.</summary>
    public (RunningGameBoard Board, TimeSpan SlowStart) JoinHub(string connectionId, bool demo) =>
        demo ? (demos.Join(connectionId), TimeSpan.Zero) : (board, board.SlowStart);

    /// <summary>Counts a hub viewer as gone from whichever board they joined.</summary>
    public void LeaveHub(string connectionId, bool demo)
    {
        if (demo)
            demos.Leave(connectionId);
        else
            board.Leave(connectionId);
    }
}
