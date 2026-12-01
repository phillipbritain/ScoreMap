using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using OpenTelemetry.Logs;
using OpenTelemetry.Metrics;
using OpenTelemetry.Trace;

namespace Microsoft.Extensions.Hosting;

/// <summary>
/// Logs unhandled AppDomain crashes and unobserved task exceptions through ILogger so OpenTelemetry
/// exports them to Application Insights (and the Aspire dashboard locally), flushing providers when
/// the process is terminating.
/// </summary>
public sealed class UnhandledExceptionTelemetry(
    ILogger<UnhandledExceptionTelemetry> logger,
    IServiceProvider services) : IHostedService, IDisposable
{
    private const int FlushTimeoutMilliseconds = 5000;
    private bool _subscribed;

    public Task StartAsync(CancellationToken cancellationToken)
    {
        if (!_subscribed)
        {
            AppDomain.CurrentDomain.UnhandledException += OnUnhandledException;
            TaskScheduler.UnobservedTaskException += OnUnobservedTaskException;
            _subscribed = true;
        }
        return Task.CompletedTask;
    }

    public Task StopAsync(CancellationToken cancellationToken)
    {
        Unsubscribe();
        return Task.CompletedTask;
    }

    public void Dispose() => Unsubscribe();

    public void RecordUnhandledException(object? exceptionObject, bool isTerminating)
    {
        if (exceptionObject is Exception exception)
            logger.LogCritical(exception, "Unhandled exception (terminating: {IsTerminating})", isTerminating);
        else
            logger.LogCritical("Unhandled non-exception crash object: {ExceptionObject} (terminating: {IsTerminating})",
                exceptionObject, isTerminating);

        if (isTerminating)
            FlushTelemetry();
    }

    public void RecordUnobservedTaskException(AggregateException exception) =>
        logger.LogError(exception, "Unobserved task exception");

    private void OnUnhandledException(object sender, UnhandledExceptionEventArgs args) =>
        RecordUnhandledException(args.ExceptionObject, args.IsTerminating);

    private void OnUnobservedTaskException(object? sender, UnobservedTaskExceptionEventArgs args) =>
        RecordUnobservedTaskException(args.Exception);

    private void FlushTelemetry()
    {
        services.GetService<LoggerProvider>()?.ForceFlush(FlushTimeoutMilliseconds);
        services.GetService<TracerProvider>()?.ForceFlush(FlushTimeoutMilliseconds);
        services.GetService<MeterProvider>()?.ForceFlush(FlushTimeoutMilliseconds);
    }

    private void Unsubscribe()
    {
        if (!_subscribed) return;
        AppDomain.CurrentDomain.UnhandledException -= OnUnhandledException;
        TaskScheduler.UnobservedTaskException -= OnUnobservedTaskException;
        _subscribed = false;
    }
}
