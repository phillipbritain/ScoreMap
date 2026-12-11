using Microsoft.Extensions.Options;
using ScoreMap.Server.Live;
using ScoreMap.Server.Scenarios;

namespace ScoreMap.Server.Games;

public static class GameDetailsEndpoint
{
    /// <summary>
    /// GET /api/game-details: the details of a game on the board, or with <c>demo=true</c> on the demo
    /// board (ADR-0019), whose games' details are made up (see <see cref="ScenarioEventDetails"/>). With
    /// <c>day</c> and <c>timeZone</c> (as <see cref="PastEventsEndpoint"/> takes them), of one of that day's
    /// Past events instead.
    /// </summary>
    public static WebApplication MapGameDetails(this WebApplication app)
    {
        var espnDirect = app.Configuration.GetValue("Highlights:EspnDirect", true);
        app.MapGet("/api/game-details", async (string id, string league, bool? demo, string? day, string? timeZone, string? eventLink,
            GameBoards boards, IOptions<List<League>> leagues, CancellationToken cancellationToken) =>
        {
            var configured = leagues.Value.FirstOrDefault(item => item.Name == league);
            var board = boards.For(demo == true);
            if (configured is null || board is null)
                return Results.NotFound();
            var past = day is null && timeZone is null ? null : ViewerDay.Parse(day, timeZone);
            if (past is null && (day is not null || timeZone is not null))
                return Results.BadRequest(ViewerDay.Expected);

            var (lookup, details) = await board.FetchDetailsAsync(configured, id, past, eventLink, cancellationToken);
            if (lookup == DetailsLookup.NotOnBoard) return Results.NotFound();
            if (details is null) return Results.StatusCode(StatusCodes.Status502BadGateway);
            // Videos play in the app for real events (ESPN's direct links) and a scenario's (a sample stream,
            // see ScenarioEventDetails), but not a demo's.
            if (espnDirect && !board.IsDemo) return Results.Ok(details);
            return Results.Ok(WithoutPlayback(details));
        });
        return app;
    }

    private static GameDetails WithoutPlayback(GameDetails details) =>
        details with { Videos = details.Videos.Select(video => video with { Playback = null }).ToArray() };
}
