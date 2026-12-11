using ScoreMap.Server.GameFeed;
using ScoreMap.Server.Games;
using ScoreMap.Server.Sports;
using ScoreMap.Server.Venues;

namespace ScoreMap.Server.Live;

// Past events: a day's Final games from the board's feed when a viewer asks (ADR-0034). Nothing here
// touches the board's games or takes its gate.
public sealed partial class RunningGameBoard
{
    /// <summary>
    /// How long a request for Past events waits for venues it has to look up afresh. One still not found
    /// is sent unplaced, with no pin; its lookup carries on and is saved, so the next request has it.
    /// </summary>
    private static readonly TimeSpan PastVenueBudget = TimeSpan.FromSeconds(3);

    /// <summary>
    /// The Final games, in every league, that started from <paramref name="from"/> up to <paramref name="to"/>
    /// on the board's clock: Past events. A league whose feed fails is left out, the others still sent.
    /// </summary>
    public async Task<IReadOnlyList<Game>> FetchPastEventsAsync(
        DateTimeOffset from, DateTimeOffset to, CancellationToken cancellationToken)
    {
        // A day still to come has none, and isn't worth asking the feed about.
        if (from > _board.GameClock.GetUtcNow())
            return [];
        var leagues = await Task.WhenAll(Leagues.Select(async league =>
            (League: league, Games: await FinalGamesOrNoneAsync(league, from, to, cancellationToken))));
        using var budget = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        budget.CancelAfter(PastVenueBudget);
        var games = await Task.WhenAll(leagues.SelectMany(found => found.Games.Select(async game =>
            _board.ToPastGame(found.League, game, await LocatePastVenueAsync(game, budget.Token)))));
        cancellationToken.ThrowIfCancellationRequested();
        return games;
    }

    /// <summary>
    /// The details of Past event <paramref name="id"/> in <paramref name="league"/>, one of those that started
    /// from <paramref name="from"/> up to <paramref name="to"/>, for the event panel. Today's take in the
    /// board's events as they turn Final, which the feed's list of the day may not have yet, so one on the
    /// board is looked up as the board's are.
    /// </summary>
    private async Task<(DetailsLookup Lookup, GameDetails? Details)> FetchPastGameDetailsAsync(
        League league, string id, DateTimeOffset from, DateTimeOffset to, CancellationToken cancellationToken)
    {
        if (Games.Any(game => game.Id == id && game.League == league.Name))
            return await FetchGameDetailsAsync(league, id, cancellationToken);
        if (from > _board.GameClock.GetUtcNow())
            return (DetailsLookup.NotOnBoard, null);
        IReadOnlyList<ProviderGame> games;
        try { games = await _board.FetchFinalGamesAsync(league, from, to, cancellationToken); }
        catch (Exception e) when (!cancellationToken.IsCancellationRequested)
        {
            _logger.LogWarning(e, "Could not fetch {League}'s past events to find event {Id}", league.Name, id);
            return (DetailsLookup.FeedFailed, null);
        }
        if (games.FirstOrDefault(game => game.Id == id) is not { } found)
            return (DetailsLookup.NotOnBoard, null);
        var details = await _board.FetchGameDetailsAsync(league, id, cancellationToken);
        return details is null ? (DetailsLookup.FeedFailed, null) : (DetailsLookup.Found, WithScorelineTabs(league, details, found));
    }

    /// <summary>Finds an event on the board or in its feed for an event link.</summary>
    public async Task<(DetailsLookup Lookup, Game? Game)> FindLinkedGameAsync(string linkId, CancellationToken cancellationToken)
    {
        if (EventLinkId.Parse(Leagues, linkId) is not { } target)
            return (DetailsLookup.NotOnBoard, null);
        if (Games.FirstOrDefault(game => game.EventLinkId == linkId) is { } current)
            return (DetailsLookup.Found, current);
        var (lookup, game) = await FindProviderEventAsync(target, cancellationToken);
        if (game is null)
            return (lookup, null);
        var (league, _, _) = target;
        using var budget = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        budget.CancelAfter(PastVenueBudget);
        var location = await LocatePastVenueAsync(game, budget.Token);
        cancellationToken.ThrowIfCancellationRequested();
        return (DetailsLookup.Found, _board.ToLinkedGame(league, game, location));
    }

    /// <summary>Details for a linked event outside the running game board's pin window.</summary>
    private async Task<(DetailsLookup Lookup, GameDetails? Details)> FetchLinkedGameDetailsAsync(
        League league, string id, string linkId, ViewerDay? past, CancellationToken cancellationToken)
    {
        if (EventLinkId.Parse(Leagues, linkId) is not { } target || target.League != league || target.Id != id)
            return (DetailsLookup.NotOnBoard, null);
        var (lookup, game) = await FindProviderEventAsync(target, cancellationToken);
        if (game is null)
            return (lookup, null);
        if (game.Status is ProviderStatus.Canceled or ProviderStatus.Postponed or ProviderStatus.Suspended)
            return (DetailsLookup.NotOnBoard, null);
        if (past is { } day && (game.Status != ProviderStatus.Final || game.StartTime < day.From || game.StartTime >= day.To))
            return (DetailsLookup.NotOnBoard, null);
        var details = await _board.FetchGameDetailsAsync(league, id, cancellationToken);
        return details is null ? (DetailsLookup.FeedFailed, null) : (DetailsLookup.Found, WithScorelineTabs(league, details, game));
    }

    private static GameDetails WithScorelineTabs(League league, GameDetails details, ProviderGame game)
    {
        var rules = SportRules.For(league.Sport);
        return rules.WithScorelineTabs(details, rules.Scoreline(game) is not null);
    }

    private async Task<(DetailsLookup Lookup, ProviderGame? Game)> FindProviderEventAsync(
        (League League, string Id, string? ParentId) target, CancellationToken cancellationToken)
    {
        try
        {
            var game = await _board.FindEventAsync(target.League, target.Id, target.ParentId, cancellationToken);
            return game is null ? (DetailsLookup.NotOnBoard, null) : (DetailsLookup.Found, game);
        }
        catch (Exception error) when (!cancellationToken.IsCancellationRequested)
        {
            _logger.LogWarning(error, "Could not look up event {Id} in {League}", target.Id, target.League.Name);
            return (DetailsLookup.FeedFailed, null);
        }
    }

    private async Task<IReadOnlyList<ProviderGame>> FinalGamesOrNoneAsync(
        League league, DateTimeOffset from, DateTimeOffset to, CancellationToken cancellationToken)
    {
        try { return await _board.FetchFinalGamesAsync(league, from, to, cancellationToken); }
        catch (Exception e) when (!cancellationToken.IsCancellationRequested)
        {
            _logger.LogWarning(e, "Could not fetch {League}'s past events; leaving them out", league.Name);
            return [];
        }
    }

    /// <summary>Where a Past event's pin goes: where it is known to, else where a lookup finds within the budget.</summary>
    private async Task<VenueLocation> LocatePastVenueAsync(ProviderGame game, CancellationToken budget)
    {
        var known = _board.KnownVenue(game);
        if (known.FoundBy != LocationSource.Nowhere)
            return known;
        // On the board's lifetime, not the request's, so a lookup still going when the budget runs out carries on.
        var lookup = _board.LocateVenueAsync(game, _lifetime.Token);
        try { return await lookup.WaitAsync(budget); }
        catch (OperationCanceledException) when (budget.IsCancellationRequested)
        {
            _ = lookup.ContinueWith(failed => _ = failed.Exception, TaskContinuationOptions.OnlyOnFaulted);
            return known;
        }
    }
}
