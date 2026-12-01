using Microsoft.Net.Http.Headers;

namespace ScoreMap.Server.Telemetry;

public static class TelemetryEndpoints
{
    public const string Path = "/api/telemetry";

    public sealed record BrowserTelemetryConfig(string? ConnectionString);

    /// <summary>
    /// Exposes the browser's Application Insights connection string at runtime so the static bundle
    /// can be built once in CI and pointed at any Azure resource at deploy time.
    /// </summary>
    public static WebApplication MapTelemetry(this WebApplication app)
    {
        app.MapGet(Path, (IConfiguration configuration, HttpContext context) =>
        {
            context.Response.Headers.CacheControl = CacheControlHeaderValue.NoStoreString;
            var configured = configuration["Telemetry:BrowserConnectionString"]
                ?? configuration["APPLICATIONINSIGHTS_CONNECTION_STRING"];
            var connectionString = string.IsNullOrWhiteSpace(configured) ? null : configured.Trim();
            return Results.Ok(new BrowserTelemetryConfig(connectionString));
        });
        return app;
    }
}
