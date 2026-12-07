using ScoreMap.Server.GameFeed;
using ScoreMap.Server.Games;
using ScoreMap.Server.Tests.Support;
using static ScoreMap.Server.Tests.Support.TestGames;

namespace ScoreMap.Server.Tests;

/// <summary>The extra detail for the event panel a connected client receives with each game.</summary>
public class GameDetailTests
{
    private static async Task<Game> SnapshotOfAsync(ProviderGame game)
    {
        await using var server = new ScoreMapServer();
        server.Feed.SetScoreboard(game.LeagueKey, game with { StartTime = server.Clock.GetUtcNow().AddHours(-1) });
        await using var client = await server.ConnectClientAsync();
        return await client.GameMatchingAsync(g => g.Id == game.Id);
    }

    private static ProviderGame Live(string leagueKey) =>
        Game("1", leagueKey, DateTimeOffset.MinValue, ProviderStatus.InProgress, 1, 0, "4:12", 3);

    [Fact]
    public async Task Teams_carry_their_rank_record_location_and_nickname_and_the_game_its_note()
    {
        var game = Live(Nfl) with
        {
            Note = "AFC Wild Card Playoffs",
        };
        game = game with
        {
            Contest = new ProviderSides(
                game.Sides().Home with { Rank = 17, Record = "5-2" },
                game.Sides().Away with { Record = "6-0", Location = "Houston", Nickname = "Texans" }),
        };

        var sent = await SnapshotOfAsync(game);

        Assert.Equal((17, "5-2"), (sent.Sides().Home.Rank, sent.Sides().Home.Record));
        Assert.Equal(("Houston", "Texans"), (sent.Sides().Away.Location, sent.Sides().Away.Nickname));
        Assert.Equal((null, "6-0"), (sent.Sides().Away.Rank, sent.Sides().Away.Record));
        Assert.Equal("AFC Wild Card Playoffs", sent.Note);
    }

    [Fact]
    public async Task Game_carries_its_ESPN_page()
    {
        var sent = await SnapshotOfAsync(Live(Nfl) with { EspnUrl = "https://www.espn.com/nfl/game/_/gameId/1" });

        Assert.Equal("https://www.espn.com/nfl/game/_/gameId/1", sent.EspnUrl);
    }

    [Fact]
    public async Task Game_carries_its_TV_networks()
    {
        var sent = await SnapshotOfAsync(Live(Nfl) with { Tv = "ESPN, ABC" });

        Assert.Equal("ESPN, ABC", sent.Tv);
    }

    [Fact]
    public async Task Situation_is_sent_while_the_game_is_live()
    {
        var situation = new ProviderSituation("Mahomes pass short right to Kelce for 8 yards", "2nd & 2 at BUF 34", "KC");

        var sent = await SnapshotOfAsync(Live(Nfl) with { Situation = situation });

        Assert.Equal(new GameSituation("Mahomes pass short right to Kelce for 8 yards", "2nd & 2 at BUF 34", "KC",
            null, null, null, false, false, false), sent.Situation);
    }

    [Theory]
    [InlineData(ProviderPeriodPhase.InningTop, "AWAY")]
    [InlineData(ProviderPeriodPhase.InningBottom, "HOME")]
    [InlineData(ProviderPeriodPhase.InningMiddle, null)]
    public async Task Baseball_side_in_possession_is_the_batting_side_by_the_half_inning(ProviderPeriodPhase phase, string? batting)
    {
        var game = Live("baseball/mlb");
        game = game with
        {
            Phase = phase,
            Contest = new ProviderSides(game.Sides().Home with { Abbreviation = "HOME" }, game.Sides().Away with { Abbreviation = "AWAY" }),
            Situation = new ProviderSituation("Snell pitches to Chourio", Balls: 1, Strikes: 2, Outs: 1),
        };

        var sent = await SnapshotOfAsync(game);

        Assert.Equal(batting, sent.Situation?.Possession);
    }

    [Fact]
    public async Task Situation_is_not_sent_once_the_game_is_over()
    {
        var game = Live(Nfl) with { Status = ProviderStatus.Final, Situation = new ProviderSituation("End of game") };

        Assert.Null((await SnapshotOfAsync(game)).Situation);
    }

    [Fact]
    public async Task Soccer_goals_and_cards_are_sent_in_order()
    {
        var game = Live("soccer/eng.1") with
        {
            KeyEvents =
            [
                new ProviderKeyEvent(KeyEventKind.Goal, "KC", "Declan Rice", "38'"),
                new ProviderKeyEvent(KeyEventKind.YellowCard, "BUF", null, "58'"),
            ],
        };

        var sent = await SnapshotOfAsync(game);

        Assert.Equal([
            new KeyEvent(KeyEventKind.Goal, "KC", "Declan Rice", "38'"),
            new KeyEvent(KeyEventKind.YellowCard, "BUF", null, "58'"),
        ], sent.KeyEvents);
    }

    [Fact]
    public async Task A_new_card_is_pushed_as_an_update_and_the_same_cards_again_are_not()
    {
        await using var server = new ScoreMapServer();
        var game = LiveGame(server.Clock, "401", leagueKey: "soccer/eng.1") with
        {
            KeyEvents = [new ProviderKeyEvent(KeyEventKind.YellowCard, "BUF", "Josh Allen", "12'")],
        };
        server.Feed.SetScoreboard("soccer/eng.1", game);
        await using var client = await server.ConnectClientAsync();
        await client.GameMatchingAsync(g => g.Id == game.Id);

        // The same cards, in a new list as every fetch makes, then a second card.
        server.Feed.SetScoreboard("soccer/eng.1", game with { KeyEvents = game.KeyEvents.ToList() });
        var fetched = server.Feed.Fetches("soccer/eng.1");
        server.Clock.Advance(TimeSpan.FromSeconds(15));
        await server.Feed.WaitForFetchesAsync("soccer/eng.1", fetched + 1);
        server.Feed.SetScoreboard("soccer/eng.1", game with
        {
            KeyEvents = [.. game.KeyEvents, new ProviderKeyEvent(KeyEventKind.RedCard, "KC", "Patrick Mahomes", "40'")],
        });
        server.Clock.Advance(TimeSpan.FromSeconds(15));

        var change = await client.NextChangeAsync();
        Assert.Equal(GameChangeKind.Updated, change.Kind);
        Assert.Equal(2, change.Game.KeyEvents.Count);
    }
}
