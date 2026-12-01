using System.Net;
using System.Net.Http.Json;
using Azure.Monitor.OpenTelemetry.AspNetCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using ScoreMap.Server.Tests.Support;

namespace ScoreMap.Server.Tests;

/// <summary>
/// Server and browser telemetry setup: the server exposes the browser's Application Insights
/// connection string at runtime and exports server logs, exceptions and sampled traces through
/// OpenTelemetry when configured.
/// </summary>
public class TelemetryTests
{
    private const string FakeConnectionString =
        "InstrumentationKey=00000000-0000-0000-0000-000000000000;IngestionEndpoint=https://eastus2-0.in.applicationinsights.azure.com/";

    private const string BrowserOverrideConnectionString =
        "InstrumentationKey=11111111-1111-1111-1111-111111111111;IngestionEndpoint=https://eastus2-0.in.applicationinsights.azure.com/";

    private sealed record TelemetryConfig(string? ConnectionString);

    [Fact]
    public async Task Telemetry_endpoint_reports_no_connection_string_when_unconfigured()
    {
        await using var server = new ScoreMapServer();
        using var client = server.CreateClient();

        var response = await client.GetAsync("/api/telemetry", TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.True(response.Headers.CacheControl?.NoStore);
        var config = await response.Content.ReadFromJsonAsync<TelemetryConfig>(TestContext.Current.CancellationToken);
        Assert.NotNull(config);
        Assert.Null(config.ConnectionString);
    }

    [Fact]
    public async Task Telemetry_endpoint_exposes_the_application_insights_connection_string()
    {
        await using var server = new ScoreMapServer();
        await using var app = server.WithWebHostBuilder(builder =>
            builder.UseSetting("APPLICATIONINSIGHTS_CONNECTION_STRING", FakeConnectionString));
        using var client = app.CreateClient();

        var config = await client.GetFromJsonAsync<TelemetryConfig>("/api/telemetry", TestContext.Current.CancellationToken);

        Assert.Equal(FakeConnectionString, config?.ConnectionString);
    }

    [Fact]
    public async Task Browser_connection_string_overrides_the_server_connection_string_and_blank_disables_browser_telemetry()
    {
        await using var server = new ScoreMapServer();
        await using var overridden = server.WithWebHostBuilder(builder =>
        {
            builder.UseSetting("APPLICATIONINSIGHTS_CONNECTION_STRING", FakeConnectionString);
            builder.UseSetting("Telemetry:BrowserConnectionString", BrowserOverrideConnectionString);
        });
        using var overriddenClient = overridden.CreateClient();
        var overriddenConfig = await overriddenClient.GetFromJsonAsync<TelemetryConfig>("/api/telemetry", TestContext.Current.CancellationToken);
        Assert.Equal(BrowserOverrideConnectionString, overriddenConfig?.ConnectionString);

        await using var disabled = server.WithWebHostBuilder(builder =>
        {
            builder.UseSetting("APPLICATIONINSIGHTS_CONNECTION_STRING", FakeConnectionString);
            builder.UseSetting("Telemetry:BrowserConnectionString", "   ");
        });
        using var disabledClient = disabled.CreateClient();
        var disabledConfig = await disabledClient.GetFromJsonAsync<TelemetryConfig>("/api/telemetry", TestContext.Current.CancellationToken);
        Assert.Null(disabledConfig?.ConnectionString);
    }

    [Fact]
    public async Task Azure_monitor_exports_every_log_and_exception_while_sampling_request_traces()
    {
        await using var server = new ScoreMapServer();
        await using var app = server.WithWebHostBuilder(builder =>
            builder.UseSetting("APPLICATIONINSIGHTS_CONNECTION_STRING", FakeConnectionString));

        var options = app.Services.GetRequiredService<IOptions<AzureMonitorOptions>>().Value;

        Assert.Equal(FakeConnectionString, options.ConnectionString);
        Assert.False(options.EnableTraceBasedLogsSampler);
        Assert.True(options.TracesPerSecond is > 0);
    }

    [Fact]
    public async Task Trace_sampling_supports_configured_rate_limit_or_fixed_ratio()
    {
        await using var server = new ScoreMapServer();
        await using var rateLimited = server.WithWebHostBuilder(builder =>
        {
            builder.UseSetting("APPLICATIONINSIGHTS_CONNECTION_STRING", FakeConnectionString);
            builder.UseSetting("Telemetry:TracesPerSecond", "2.5");
        });
        var rateOptions = rateLimited.Services.GetRequiredService<IOptions<AzureMonitorOptions>>().Value;
        Assert.Equal(2.5, rateOptions.TracesPerSecond);
        Assert.False(rateOptions.EnableTraceBasedLogsSampler);

        await using var fixedRatio = server.WithWebHostBuilder(builder =>
        {
            builder.UseSetting("APPLICATIONINSIGHTS_CONNECTION_STRING", FakeConnectionString);
            builder.UseSetting("Telemetry:SamplingRatio", "0.25");
        });
        var ratioOptions = fixedRatio.Services.GetRequiredService<IOptions<AzureMonitorOptions>>().Value;
        Assert.Null(ratioOptions.TracesPerSecond);
        Assert.Equal(0.25f, ratioOptions.SamplingRatio);
        Assert.False(ratioOptions.EnableTraceBasedLogsSampler);
    }

    [Fact]
    public async Task Azure_monitor_is_not_configured_when_connection_string_is_absent_or_blank()
    {
        await using var server = new ScoreMapServer();
        await using var app = server.WithWebHostBuilder(builder =>
            builder.UseSetting("APPLICATIONINSIGHTS_CONNECTION_STRING", "   "));

        var options = app.Services.GetRequiredService<IOptions<AzureMonitorOptions>>().Value;

        Assert.Null(options.ConnectionString);
    }

    [Fact]
    public async Task Unhandled_and_unobserved_exceptions_are_logged_so_opentelemetry_exports_them()
    {
        await using var server = new ScoreMapServer();
        var reporter = server.Services.GetRequiredService<Microsoft.Extensions.Hosting.UnhandledExceptionTelemetry>();
        var crash = new InvalidOperationException("simulated crash");
        var unobserved = new InvalidOperationException("simulated background failure");

        reporter.RecordUnhandledException(crash, isTerminating: false);
        reporter.RecordUnobservedTaskException(new AggregateException(unobserved));

        Assert.Contains(server.Logs.Entries, entry =>
            entry.Level == LogLevel.Critical && ReferenceEquals(entry.Exception, crash));
        Assert.Contains(server.Logs.Entries, entry =>
            entry.Level == LogLevel.Error && entry.Exception is AggregateException agg && agg.InnerExceptions.Contains(unobserved));
    }
}
