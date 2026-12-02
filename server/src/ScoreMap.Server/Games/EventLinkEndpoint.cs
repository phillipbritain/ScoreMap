using ScoreMap.Server.Live;

namespace ScoreMap.Server.Games;

public static class EventLinkEndpoint
{
    public static WebApplication MapEventLinks(this WebApplication app)
    {
        app.MapGet("/api/event-link", async (string id, bool? demo, GameBoards boards,
            CancellationToken cancellationToken) =>
        {
            var board = boards.For(demo == true);
            var (lookup, game) = board is null
                ? (DetailsLookup.NotOnBoard, null)
                : await board.FindLinkedGameAsync(id, cancellationToken);
            return lookup switch
            {
                DetailsLookup.FeedFailed => Results.StatusCode(StatusCodes.Status502BadGateway),
                DetailsLookup.Found => Results.Ok(game),
                _ => Results.NotFound(),
            };
        });
        return app;
    }
}
