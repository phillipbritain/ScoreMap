using System.Globalization;
using ScoreMap.Server.Live;
using ScoreMap.Server.Scenarios;

namespace ScoreMap.Server.Games;

public static class PastEventsEndpoint
{
    /// <summary>
    /// GET /api/past-events?day=2026-11-28&amp;timeZone=Europe/London: Past events (ADR-0034), the Final
    /// events that started on the viewer's day <c>day</c> in their time zone <c>timeZone</c>, in every
    /// league; with <c>demo=true</c> the demo board's (ADR-0019). A bad day or time zone is a bad request.
    /// </summary>
    public static WebApplication MapPastEvents(this WebApplication app)
    {
        app.MapGet("/api/past-events", async (string? day, string? timeZone, bool? demo, RunningGameBoard board,
            DemoBoard demos, CancellationToken cancellationToken) =>
        {
            if (ViewerDay.Parse(day, timeZone) is not { } span)
                return Results.BadRequest(ViewerDay.Expected);
            var games = demo == true ? demos.Running : board;
            if (games is null)
                return Results.Ok(Array.Empty<Game>());
            return Results.Ok(await games.FetchPastEventsAsync(span.From, span.To, cancellationToken));
        });
        return app;
    }
}

/// <summary>A viewer's own day: from its first moment in their time zone up to the next day's.</summary>
public readonly record struct ViewerDay(DateTimeOffset From, DateTimeOffset To)
{
    /// <summary>What a request giving a bad day or time zone is told.</summary>
    public const string Expected = "Give the day as yyyy-MM-dd and the time zone by its IANA name";

    /// <summary>The day <paramref name="day"/> (yyyy-MM-dd) in the IANA time zone <paramref name="timeZone"/>, or null if either is bad.</summary>
    public static ViewerDay? Parse(string? day, string? timeZone)
    {
        if (!DateOnly.TryParseExact(day, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var date)
            || string.IsNullOrWhiteSpace(timeZone) || !TimeZoneInfo.TryFindSystemTimeZoneById(timeZone, out var zone)
            || date == DateOnly.MaxValue)
            return null;
        return new ViewerDay(StartOf(date, zone), StartOf(date.AddDays(1), zone));
    }

    /// <summary>When a day starts in a time zone: at midnight, or where clocks skip midnight, as soon after as they read.</summary>
    private static DateTimeOffset StartOf(DateOnly date, TimeZoneInfo zone)
    {
        var local = date.ToDateTime(TimeOnly.MinValue);
        while (zone.IsInvalidTime(local))
            local = local.AddMinutes(15);
        return new DateTimeOffset(local, zone.GetUtcOffset(local)).ToUniversalTime();
    }
}
