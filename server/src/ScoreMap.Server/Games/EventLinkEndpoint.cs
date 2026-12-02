using ScoreMap.Server.Live;
using ScoreMap.Server.Scenarios;

namespace ScoreMap.Server.Games;

public static class EventLinkEndpoint
{
    public static WebApplication MapEventLinks(this WebApplication app)
    {
        app.MapGet("/api/event-link", async (string id, bool? demo, RunningGameBoard board,
            DemoBoard demos, CancellationToken cancellationToken) =>
        {
            var source = demo == true ? demos.Running : board;
            var (lookup, game) = source is null
                ? (DetailsLookup.NotOnBoard, null)
                : await source.FindLinkedGameAsync(id, cancellationToken);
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
