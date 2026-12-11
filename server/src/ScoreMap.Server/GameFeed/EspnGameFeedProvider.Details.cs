using System.Collections.Concurrent;
using System.Globalization;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Extensions.Caching.Memory;
using ScoreMap.Server.Games;
using ScoreMap.Server.Sports;

namespace ScoreMap.Server.GameFeed;

public sealed partial class EspnGameFeedProvider
{
    // Summary payloads are large. Share one lookup per event across viewers and limit total
    // concurrency. A viewer closing the panel stops waiting without canceling other viewers' lookup.
    private static readonly TimeSpan DetailsLifetime = TimeSpan.FromSeconds(20);
    private readonly MemoryCache _detailsCache = new(new MemoryCacheOptions { SizeLimit = 512 });
    private readonly SemaphoreSlim _summarySlots = new(4);
    private readonly ConcurrentDictionary<(string League, string Game), Lazy<Task<GameDetails?>>> _summaryWork = new();

    public async Task<GameDetails?> FetchGameDetailsAsync(League league, string id, CancellationToken cancellationToken)
    {
        cancellationToken.ThrowIfCancellationRequested();
        if (!id.All(char.IsAsciiDigit) || id.Length == 0)
            return GameDetails.Empty;
        // ESPN gives tennis match IDs inside tournament summaries. They are not summary event IDs.
        if (league.Sport == Sport.Tennis)
            return GameDetails.Empty with { Tabs = SportRules.For(league.Sport).DetailTabs(upcoming: false) };
        var key = (league.Key.Split('?')[0], id);
        if (_detailsCache.TryGetValue<GameDetails?>(key, out var cached))
            return cached;

        var lookup = _summaryWork.GetOrAdd(key, _ => new Lazy<Task<GameDetails?>>(() => LoadDetailsAsync(league, key)));
        return await lookup.Value.WaitAsync(cancellationToken);
    }

    private async Task<GameDetails?> LoadDetailsAsync(League league, (string League, string Game) key)
    {
        try
        {
            // Another request may have completed between the cache read and publishing this task.
            if (_detailsCache.TryGetValue<GameDetails?>(key, out var cached))
                return cached;

            await _summarySlots.WaitAsync();
            GameDetails? details;
            var lifetime = DetailsLifetime;
            try
            {
                var summary = await http.GetFromJsonAsync<Summary>($"{key.League}/summary?event={key.Game}");
                var now = clock.GetUtcNow();
                details = summary is null ? null : ToGameDetails(summary, league, now);
                if (details is not null && league.Sport == Sport.Baseball
                    && summary?.Header?.Competitions?.FirstOrDefault()?.Status?.Type?.State == "in")
                {
                    details = details with { AtBat = await LiveAtBatAsync(key, details.Stats) };
                }
                if (summary is not null && FinalFromBeforeYesterday(summary, now))
                    lifetime = FinishedDayLifetime;
            }
            catch (Exception error) when (error is HttpRequestException or JsonException or OperationCanceledException)
            {
                details = null;
            }
            finally
            {
                _summarySlots.Release();
            }

            _detailsCache.Set(key, details, new MemoryCacheEntryOptions
            {
                AbsoluteExpirationRelativeToNow = lifetime,
                Size = 1,
            });
            return details;
        }
        finally
        {
            _summaryWork.TryRemove(key, out _);
        }
    }

    /// <summary>
    /// Whether the summary is of a Final event that started before yesterday, as a Past event's from a
    /// finished day is: its summary won't change, so it is kept as long as a finished day's scoreboard.
    /// </summary>
    private static bool FinalFromBeforeYesterday(Summary summary, DateTimeOffset now) =>
        summary.Header?.Competitions?.FirstOrDefault() is { Status.Type.Completed: true, Date: { } start }
        && start < now.AddDays(-2);

    private async Task<List<GameAtBatLine>> LiveAtBatAsync((string League, string Game) key, IReadOnlyList<GameStatTeam> stats)
    {
        if (!_liveAtBat.TryGetValue<LiveAtBatInfo>(key, out var live) || live is null)
            return [];
        var batter = live.Batter;
        if (batter?.Id is { } batterId && live.SeasonYear is { } year && live.SeasonType is { } type)
        {
            var season = await SeasonBattingAsync(key.League, batterId, year, type, CancellationToken.None);
            if (season is not null)
                batter = batter with { Season = season };
        }
        return GameAtBat.From(batter, live.Pitcher, live.Possession, live.HomeAbbr, live.AwayAbbr, stats);
    }

    private static DateTimeOffset? ParseDate(string? value) =>
        DateTimeOffset.TryParse(value, CultureInfo.InvariantCulture,
            DateTimeStyles.AssumeUniversal | DateTimeStyles.AdjustToUniversal, out var date) ? date : null;

    private static GameDetails ToGameDetails(Summary summary, League league, DateTimeOffset now)
    {
        var competition = summary.Header?.Competitions?.FirstOrDefault();
        var competitors = competition?.Competitors ?? [];
        var home = competitors.Find(team => team.HomeAway == "home");
        var away = competitors.Find(team => team.HomeAway == "away");
        var plays = summary.ScoringPlays is { Count: > 0 } scoring
            ? scoring
            : summary.Plays?.Where(play => play.ScoringPlay == true).ToList() ?? [];
        var football = league.Sport == Sport.Football ? summary.Drives : null;

        var rules = SportRules.For(league.Sport);
        return WithTabs(new GameDetails(
            PeriodScores(league, home?.Linescores ?? [], away?.Linescores ?? []), home?.Score, away?.Score,
            plays.Select(play => ToScoringPlay(play, competitors) is { } score
                ? new GameScoringPlay(score.Team, score.Text, rules.When(score, league), play.HomeScore, play.AwayScore)
                {
                    Scorer = league.Sport == Sport.Hockey ? ToScorer(play.Participants) : null,
                }
                : null).OfType<GameScoringPlay>().ToList(),
            DriveList(football, league),
            rules.HasGamePageTabs ? [] : ToPlayerStats(summary.Boxscore),
            (summary.Videos ?? []).Where(video => !string.IsNullOrWhiteSpace(video.Headline) && IsEspnVideo(VideoUrl(video)))
                .Select(video => new GameVideo(video.Headline!, VideoUrl(video)!, video.Duration, ParseDate(video.OriginalPublishDate),
                    EspnAsset(video.Thumbnail, "espnmedia-cdn.akamaized.net", "/espn/media/", ".jpg", ".jpeg", ".png", ".webp")
                        ?? EspnAsset(video.Thumbnail, "a.espncdn.com", "/", ".jpg", ".jpeg", ".png", ".webp"),
                    EspnPlayback(video, now)))
                .DistinctBy(video => video.Url).ToList(),
            (competition?.Broadcasts ?? []).Concat(summary.Broadcasts ?? [])
                .Where(broadcast => !string.Equals(broadcast.Type?.ShortName, "Radio", StringComparison.OrdinalIgnoreCase))
                .Select(broadcast => broadcast.Media?.ShortName ?? broadcast.Name)
                .OfType<string>().Where(name => !string.IsNullOrWhiteSpace(name)).Distinct(StringComparer.OrdinalIgnoreCase).ToList()),
            summary, league);
    }

    private static List<GamePeriodScore> PeriodScores(League league, List<SummaryLinescore> home, List<SummaryLinescore> away)
    {
        var rules = SportRules.For(league.Sport);
        var periodCount = Math.Max(home.Count, away.Count);
        if (periodCount == 0 || !rules.HasLineScore)
            return [];

        return Enumerable.Range(1, Math.Max(periodCount, league.Regulation)).Select(period => new GamePeriodScore(
            rules.PeriodLabel(league, period),
            home.ElementAtOrDefault(period - 1)?.DisplayValue, away.ElementAtOrDefault(period - 1)?.DisplayValue)).ToList();
    }

    private static List<GameStatTeam> ToPlayerStats(SummaryBoxscore? boxscore)
    {
        var teams = new List<GameStatTeam>();
        foreach (var group in boxscore?.Players ?? [])
        {
            if (group.Team?.Abbreviation is not { Length: > 0 } team)
                continue;
            var sections = new List<GameStatSection>();
            foreach (var category in group.Statistics ?? [])
            {
                if (category.Labels is not { Count: > 0 } columns || (category.Text ?? category.Name) is not { Length: > 0 } name)
                    continue;
                var players = (category.Athletes ?? []).Where(player => player.Athlete?.DisplayName is { Length: > 0 } &&
                    player.Stats?.Count == columns.Count)
                    .Select(player => new GameStatPlayer(player.Athlete!.DisplayName!, player.Stats!)).ToList();
                if (players.Count > 0)
                    sections.Add(new GameStatSection(name, columns, players));
            }
            if (sections.Count > 0)
                teams.Add(new GameStatTeam(team, sections));
        }
        return teams;
    }

    private static string? VideoUrl(SummaryVideo video) => video.Links?.Web?.Href ?? video.Links?.Web?.Self?.Href;

    private static bool IsEspnVideo(string? value) => Uri.TryCreate(value, UriKind.Absolute, out var url)
        && url.Scheme == Uri.UriSchemeHttps && url.IsDefaultPort && url.UserInfo.Length == 0 && url.Host is "www.espn.com" or "espn.com";

    private static VideoPlayback? EspnPlayback(SummaryVideo video, DateTimeOffset now)
    {
        if (video.GeoRestrictions is { ValueKind: not (JsonValueKind.Null or JsonValueKind.Undefined) }
            || video.TimeRestrictions is { } dates &&
                (dates.EmbargoDate is not null && (ParseDate(dates.EmbargoDate) is not { } start || now < start)
                    || dates.ExpirationDate is not null && (ParseDate(dates.ExpirationDate) is not { } end || now >= end))
            || video.DeviceRestrictions is { } devices && (devices.Type != "whitelist"
                || devices.Devices is not { } allowed || !new[] { "desktop", "handset", "tablet", "ipad" }.All(allowed.Contains)))
            return null;

        if (EspnAsset(video.Links?.Source?.Href, "espnmedia-cdn.akamaized.net", "/espn/media/", ".mp4") is { } mp4)
            return new("mp4", mp4);
        return EspnAsset(video.Links?.Source?.Hls?.Href, "cmp-espn.media.dssott.com", "/opp/hls/espn/", ".m3u8") is { } hls
            ? new("hls", hls) : null;
    }

    private static string? EspnAsset(string? value, string host, string prefix, params string[] extensions) =>
        Uri.TryCreate(value, UriKind.Absolute, out var url) && url.Scheme == Uri.UriSchemeHttps && url.Host == host
        && url.IsDefaultPort && url.UserInfo.Length == 0 && url.AbsolutePath.StartsWith(prefix, StringComparison.Ordinal)
        && extensions.Any(extension => url.AbsolutePath.EndsWith(extension, StringComparison.OrdinalIgnoreCase)) ? url.AbsoluteUri : null;

    /// <summary>A hockey goal's scorer and those who assisted, from its participants; null when it names no scorer.</summary>
    private static GameScorer? ToScorer(List<PlayParticipant>? participants)
    {
        var scorer = participants?.Find(p => p.Type == "scorer");
        if (scorer?.Athlete?.DisplayName is not { Length: > 0 } name)
            return null;
        var assists = participants!.Where(p => p.Type == "assister" && p.Athlete?.DisplayName is { Length: > 0 })
            .Select(p => new GameAssist(p.Athlete!.DisplayName!, p.YtdAssists)).ToList();
        return new GameScorer(name,
            EspnAsset(scorer.Athlete.Headshot?.Href, "a.espncdn.com", "/i/headshots/", ".png", ".jpg", ".jpeg", ".webp"),
            scorer.YtdGoals, assists);
    }

    private sealed record Summary(SummaryHeader? Header, List<Play>? ScoringPlays, List<Play>? Plays,
        SummaryDrives? Drives, SummaryBoxscore? Boxscore, List<SummaryVideo>? Videos, List<SummaryBroadcast>? Broadcasts,
        List<SummaryLeaderTeam>? Leaders = null, List<SummaryCommentary>? Commentary = null, List<SummaryRoster>? Rosters = null,
        SummaryPredictor? Predictor = null, SummaryStandings? Standings = null, List<SummaryOnIce>? OnIce = null);
    // Hockey: each team's players on the ice now, by athlete id.
    private sealed record SummaryOnIce(string? TeamId, List<SummaryOnIceEntry>? Entries);
    private sealed record SummaryOnIceEntry(string? AthleteId);
    private sealed record SummaryHeader(List<SummaryCompetition>? Competitions);
    private sealed record SummaryCompetition(List<SummaryCompetitor>? Competitors, List<SummaryBroadcast>? Broadcasts,
        DateTimeOffset? Date = null, Status? Status = null);
    private sealed record SummaryCompetitor(string? Id, Team? Team, string? HomeAway, string? Score, List<SummaryLinescore>? Linescores);
    private sealed record SummaryLinescore(string? DisplayValue);
    private sealed record SummaryBroadcast(SummaryName? Type, SummaryName? Media, string? Name);
    private sealed record SummaryName(string? ShortName);
    private sealed record SummaryBoxscore(List<SummaryStatTeam>? Players, List<SummaryTeamStats>? Teams = null);
    private sealed record SummaryStatTeam(Team? Team, List<SummaryStatSection>? Statistics);
    // Baseball's groups have a Type ("batting") and no Name.
    private sealed record SummaryStatSection(string? Name, string? Text, List<string>? Labels, List<SummaryStatPlayer>? Athletes,
        string? Type = null, List<string>? Totals = null);
    private sealed record SummaryStatPlayer(SummaryAthlete? Athlete, List<string>? Stats, bool? Starter = null, bool? DidNotPlay = null,
        string? Reason = null, SummaryPosition? Position = null);
    private sealed record SummaryVideo(string? Headline, int? Duration, SummaryVideoLinks? Links, string? Thumbnail,
        string? OriginalPublishDate, JsonElement? GeoRestrictions, SummaryVideoDates? TimeRestrictions, SummaryVideoDevices? DeviceRestrictions);
    private sealed record SummaryVideoDates(string? EmbargoDate, string? ExpirationDate);
    private sealed record SummaryVideoDevices(string? Type, List<string>? Devices);
    private sealed record SummaryVideoLinks(SummaryWebLink? Web, SummaryVideoSource? Source);
    private sealed record SummaryVideoSource(string? Href, Link? Hls);
    private sealed record SummaryWebLink(string? Href, Link? Self);
}
