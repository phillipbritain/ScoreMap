using System.Globalization;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.Extensions.Options;
using ScoreMap.Server.GameFeed;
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

        // The welcome tour's games are made up in the browser, so it sends the facts the details need.
        app.MapPost("/api/tour-game-details", async (HttpRequest request, IOptions<List<League>> leagues,
            CancellationToken cancellationToken) =>
        {
            TourGame? game;
            try
            {
                game = await JsonSerializer.DeserializeAsync<TourGame>(request.Body, TourJson, cancellationToken);
            }
            catch (JsonException)
            {
                return Results.BadRequest();
            }
            var configured = leagues.Value.FirstOrDefault(item => item.Name == game?.League);
            if (game is null || configured is null || !game.Id.StartsWith(TourGamePrefix, StringComparison.Ordinal))
                return Results.NotFound();
            return Results.Ok(WithoutPlayback(ScenarioEventDetails.For(configured, game.ToProviderGame(configured), game.FootballPlays)));
        });
        return app;
    }

    private static GameDetails WithoutPlayback(GameDetails details) =>
        details with { Videos = details.Videos.Select(video => video with { Playback = null }).ToArray() };

    /// <summary>How the welcome tour's games' ids begin; nothing else is made up details for.</summary>
    public const string TourGamePrefix = "tour-";

    private static readonly JsonSerializerOptions TourJson = new(JsonSerializerDefaults.Web)
    {
        AllowOutOfOrderMetadataProperties = true,
        Converters = { new JsonStringEnumConverter<ProviderPeriodPhase>(allowIntegerValues: false) },
    };

    /// <summary>The parts of a welcome tour's game that its made-up details are made from.</summary>
    private sealed record TourGame(string Id, string League, GameStatus Status, GameContest Contest,
        int? Period, ProviderPeriodPhase Phase, int? HomeScore, int? AwayScore, int? Minute, string? Note, int? FootballPlays)
    {
        // Soccer's minute supplies the scenario details' clock for timing scoring plays.
        private string? ScenarioClock => Minute is { } minute ? minute.ToString(CultureInfo.InvariantCulture) + "'" : null;

        public ProviderGame ToProviderGame(League league) => new(Id, league.Key, DateTimeOffset.UnixEpoch, Contest switch
            {
                GameSides sides => new ProviderSides(Team(sides.Home, HomeScore), Team(sides.Away, AwayScore)),
                GameField field => new ProviderField(field.Entries.Select(entrant =>
                    new ProviderEntrant(entrant.Position, entrant.Name, entrant.ShortName, entrant.FlagUrl, LogoUrl: entrant.LogoUrl, CarNumber: entrant.CarNumber)).ToList()),
                GameBouts card => new ProviderBouts(card.Bouts.Select(bout => new ProviderBout(bout.Id,
                    Side(bout.First), Side(bout.Second), bout.WeightClass, bout.ScheduledRounds, Provider(bout.Status),
                    bout.Round, bout.Clock)).ToList()),
                _ => new ProviderField([]),
            }, Provider(Status), ScenarioClock, Period, Venue: null, Phase)
        {
            Note = Note,
        };
        private static ProviderTeam Team(GameTeam team, int? score) => new(team.Abbreviation, team.FullName, team.LogoUrl, score);

        private static ProviderBoutSide Side(GameBoutSide side) => new(side.Name, side.ShortName, side.FlagUrl, side.Record, side.Winner);

        private static ProviderStatus Provider(GameStatus status) => status switch
        {
            GameStatus.Upcoming => ProviderStatus.Scheduled,
            GameStatus.Live => ProviderStatus.InProgress,
            GameStatus.Final => ProviderStatus.Final,
            _ => ProviderStatus.Suspended,
        };

    }
}
