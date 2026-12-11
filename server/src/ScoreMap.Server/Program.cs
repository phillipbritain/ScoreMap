using System.Net;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Options;
using ScoreMap.Server.Feedback;
using ScoreMap.Server.GameFeed;
using ScoreMap.Server.Games;
using ScoreMap.Server.Hosting;
using ScoreMap.Server.Hubs;
using ScoreMap.Server.Live;
using ScoreMap.Server.Scenarios;
using ScoreMap.Server.Telemetry;
using ScoreMap.Server.Venues;
using ScoreMap.Server.WatchLinks;

var builder = WebApplication.CreateBuilder(args);

// Aspire's service defaults: telemetry for its dashboard, health checks, service discovery (ADR-0013).
builder.AddServiceDefaults();

// Bound league by league at startup, so a misconfigured league (e.g. an unknown sport) stops the
// server straight away; binding the whole list at once would quietly skip it.
builder.Services.AddOptions<List<League>>()
    .Configure(leagues => leagues.AddRange(builder.Configuration.GetSection("Leagues").GetChildren()
        .Select(section => section.Get<League>() ?? throw new InvalidOperationException($"League {section.Path} is empty"))))
    .ValidateOnStart();
builder.Services.AddSingleton(TimeProvider.System);

// Game feed provider: ESPN's unofficial scoreboard (ADR-0001).
builder.Services.AddHttpClient(nameof(EspnGameFeedProvider), client =>
{
    client.BaseAddress = new Uri(builder.Configuration["Espn:BaseUrl"] ?? "https://site.api.espn.com/apis/site/v2/sports/");
    client.Timeout = TimeSpan.FromSeconds(10);
}).ConfigurePrimaryHttpMessageHandler(() => new SocketsHttpHandler
{
    AutomaticDecompression = DecompressionMethods.All,
    PooledConnectionLifetime = TimeSpan.FromMinutes(5),
});
builder.Services.AddSingleton<IGameFeedProvider>(sp =>
{
    var contentRoot = sp.GetRequiredService<IHostEnvironment>().ContentRootPath;
    var venueOptions = sp.GetRequiredService<IOptions<VenueOptions>>().Value;
    return new EspnGameFeedProvider(
        sp.GetRequiredService<IHttpClientFactory>().CreateClient(nameof(EspnGameFeedProvider)),
        sp.GetRequiredService<TimeProvider>(),
        Path.Combine(contentRoot, venueOptions.SavedEventVenuesPath),
        new TrackList(Path.Combine(contentRoot, venueOptions.IndyCarTracksPath),
            sp.GetRequiredService<ILogger<TrackList>>()),
        sp.GetRequiredService<ILogger<EspnGameFeedProvider>>());
});

// Venue locator, with OpenStreetMap Nominatim as its place search. The place search is a
// singleton so its rate limit holds across the whole app.
// In production the saved lookups are on a mounted file share, set by the Venues__Saved*Path
// settings (docs/deploy.md), so they survive a new revision.
builder.Services.Configure<VenueOptions>(builder.Configuration.GetSection("Venues"));
builder.Services.Configure<NominatimOptions>(builder.Configuration.GetSection("Nominatim"));
builder.Services.AddHttpClient(nameof(NominatimPlaceSearch), (sp, client) =>
{
    client.BaseAddress = sp.GetRequiredService<IOptions<NominatimOptions>>().Value.BaseUrl;
    client.Timeout = TimeSpan.FromSeconds(10);
}).ConfigurePrimaryHttpMessageHandler(() => new SocketsHttpHandler
{
    PooledConnectionLifetime = TimeSpan.FromMinutes(5),
});
builder.Services.AddSingleton<IPlaceSearch>(sp => new NominatimPlaceSearch(
    sp.GetRequiredService<IHttpClientFactory>().CreateClient(nameof(NominatimPlaceSearch)),
    sp.GetRequiredService<TimeProvider>(),
    sp.GetRequiredService<IOptions<NominatimOptions>>()));
builder.Services.AddSingleton<VenueLocator>();

// Venue photos for the event panel come from ESPN.
builder.Services.AddHttpClient(nameof(VenuePhotoSearch), client => client.Timeout = TimeSpan.FromSeconds(10))
    .ConfigurePrimaryHttpMessageHandler(() => new SocketsHttpHandler
    {
        AutomaticDecompression = DecompressionMethods.All,
        PooledConnectionLifetime = TimeSpan.FromMinutes(5),
    });
// Another league's ESPN photo of a venue, when the game's league has none, by the venue list's ids (ADR-0028).
builder.Services.AddSingleton(sp =>
{
    var venueList = Path.Combine(sp.GetRequiredService<IHostEnvironment>().ContentRootPath,
        sp.GetRequiredService<IOptions<ScenarioOptions>>().Value.VenueListPath);
    return File.Exists(venueList)
        ? new VenueLeagueCatalog(ScenarioVenue.ReadList(venueList), sp.GetRequiredService<IOptions<List<League>>>().Value)
        : VenueLeagueCatalog.Empty;
});
builder.Services.AddSingleton<IVenuePhotoSearch>(sp => new VenuePhotoSearch(
    sp.GetRequiredService<IHttpClientFactory>().CreateClient(nameof(VenuePhotoSearch)),
    sp.GetRequiredService<VenueLeagueCatalog>()));
builder.Services.AddSingleton<VenuePhotos>();

// Unofficial stream links: no game has any unless the stream finder is added (ADR-0002: hobby v1
// only; delete this AddStreamFinder line and the StreamFinder*.cs files before any public launch).
builder.Services.AddStreamFinder(builder.Configuration);
builder.Services.TryAddSingleton<IStreamLinkSource, NoStreamLinks>();

// The running board owns shared games, viewers and ordered live delivery.
builder.Services.Configure<PollingOptions>(builder.Configuration.GetSection("Polling"));
builder.Services.AddSingleton(sp =>
{
    var clock = sp.GetRequiredService<TimeProvider>();
    return new BoardSource(
        sp.GetRequiredService<IGameFeedProvider>(), clock,
        sp.GetRequiredService<IOptions<PollingOptions>>().Value,
        sp.GetRequiredService<IStreamLinkSource>(),
        BoardSource.RealTime(clock));
});
builder.Services.AddSingleton<RunningGameBoard>();
builder.Services.AddHostedService(sp => sp.GetRequiredService<RunningGameBoard>());
// Demos (ADR-0019): the worldwide scenario on a game board of its own, for whoever opens one.
builder.Services.Configure<ScenarioOptions>(builder.Configuration.GetSection("Scenarios"));
builder.Services.AddSingleton<ScenarioLibrary>();
builder.Services.AddSingleton<DemoBoard>();
builder.Services.AddSingleton<GameBoards>();
builder.Services.AddSignalR();

// Feedback from the Feedback button, filed as issues in the repo with the owner's token (only logged without one).
builder.Services.AddFeedback(builder.Configuration);

// Scenarios (ADR-0009): made-up games in place of real ones, in Development only.
builder.AddScenarios();

var app = builder.Build();

app.UseCrawlerDeterrence();
app.MapDefaultEndpoints();

// The built browser app (wwwroot, filled by `dotnet publish`; in development Vite serves it
// instead). Any page address that isn't a file or the hub gets index.html.
app.UseBrowserApp();
app.MapHub<GamesHub>(GamesHub.Path);

// The configured leagues in order, so the browser's Leagues and Colors can list every league, even one with no games now.
app.MapGet("/api/leagues", (IOptions<List<League>> leagues) =>
    leagues.Value.Select(league => new
    {
        league.Name,
        Sport = league.Sport.DisplayName(),
        Conferences = league.Conferences.Select(conference => conference.Name).Order(StringComparer.Ordinal),
    }));

app.MapFeedback();
app.MapTelemetry();

// A venue's photo for the welcome tour's own games, found as a real game's is.
app.MapVenuePhoto();

// The scenario picker's list and switch (ADR-0009); in Development only.
app.MapScenarios();

// The board's games, one line each, for an agent driving a local run; in Development only.
app.MapGameList();
app.MapGameDetails();

// Past events (ADR-0034): a picked day's Final events, from the feed when a viewer asks.
app.MapPastEvents();
app.MapEventLinks();

app.Run();

/// <summary>Exposed so tests can start the server with WebApplicationFactory.</summary>
public partial class Program;
