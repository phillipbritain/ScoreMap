using System.IO.Compression;
using System.Net;
using System.Net.Http.Headers;
using ScoreMap.Server.Tests.Support;
using static ScoreMap.Server.Tests.Support.TestGames;

namespace ScoreMap.Server.Tests.Hosting;

/// <summary>In production the server serves the built browser app alongside the games hub.</summary>
public sealed class BrowserAppTests : IDisposable
{
    private const string IndexHtml = "<!doctype html><title>ScoreMap</title>";
    private const string Script = "console.log('globe')";
    private const string Safari = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_11_1) AppleWebKit/601.2.4 "
        + "(KHTML, like Gecko) Version/9.0.1 Safari/601.2.4";

    private readonly string _browserApp = Directory.CreateTempSubdirectory("scoremap-wwwroot-").FullName;

    public BrowserAppTests()
    {
        File.WriteAllText(Path.Combine(_browserApp, "index.html"), IndexHtml);
        Directory.CreateDirectory(Path.Combine(_browserApp, "assets"));
        File.WriteAllText(Path.Combine(_browserApp, "assets", "index-abc123.js"), Script);
        File.WriteAllText(Path.Combine(_browserApp, "manifest.webmanifest"), "{}");
        // The build's compressed copies (web/vite.config.ts).
        File.WriteAllBytes(Path.Combine(_browserApp, "assets", "index-abc123.js.br"), Compress(Script, s => new BrotliStream(s, CompressionLevel.Optimal)));
        File.WriteAllBytes(Path.Combine(_browserApp, "assets", "index-abc123.js.gz"), Compress(Script, s => new GZipStream(s, CompressionLevel.Optimal)));
    }

    public void Dispose() => Directory.Delete(_browserApp, recursive: true);

    [Fact]
    public async Task The_browser_app_is_served_at_the_root()
    {
        await using var server = new ScoreMapServer { BrowserAppFolder = _browserApp };

        var response = await server.CreateClient().GetAsync("/", TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("text/html", response.Content.Headers.ContentType?.MediaType);
        Assert.Equal(IndexHtml, await response.Content.ReadAsStringAsync(TestContext.Current.CancellationToken));
    }

    [Fact]
    public async Task The_browser_apps_built_files_are_served()
    {
        await using var server = new ScoreMapServer { BrowserAppFolder = _browserApp };

        var response = await server.CreateClient().GetAsync("/assets/index-abc123.js", TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(Script, await response.Content.ReadAsStringAsync(TestContext.Current.CancellationToken));
    }

    [Fact]
    public async Task The_web_app_manifest_is_served_as_one_so_browsers_can_install_the_app()
    {
        await using var server = new ScoreMapServer { BrowserAppFolder = _browserApp };

        var response = await server.CreateClient().GetAsync("/manifest.webmanifest", TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("application/manifest+json", response.Content.Headers.ContentType?.MediaType);
    }

    [Fact]
    public async Task Any_other_page_address_gets_the_browser_app()
    {
        await using var server = new ScoreMapServer { BrowserAppFolder = _browserApp };

        var response = await server.CreateClient().GetAsync("/games/401872965", TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(IndexHtml, await response.Content.ReadAsStringAsync(TestContext.Current.CancellationToken));
    }

    [Fact]
    public async Task A_missing_file_is_not_found_rather_than_the_browser_app()
    {
        await using var server = new ScoreMapServer { BrowserAppFolder = _browserApp };

        var response = await server.CreateClient().GetAsync("/assets/index-gone.js", TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    [Theory]
    [InlineData("/", HttpStatusCode.OK)]
    [InlineData("/api/leagues", HttpStatusCode.OK)]
    [InlineData("/assets/index-abc123.js", HttpStatusCode.OK)]
    [InlineData("/assets/index-gone.js", HttpStatusCode.NotFound)]
    public async Task Responses_ask_robots_not_to_index_follow_or_archive(string path, HttpStatusCode status)
    {
        await using var server = new ScoreMapServer { BrowserAppFolder = _browserApp };

        using var response = await server.CreateClient().GetAsync(path, TestContext.Current.CancellationToken);

        Assert.Equal(status, response.StatusCode);
        Assert.Equal("noindex, nofollow, noarchive", Assert.Single(response.Headers.GetValues("X-Robots-Tag")));
    }

    [Theory]
    [InlineData("GPTBot/1.0")]
    [InlineData("Googlebot/2.1")]
    [InlineData("curl/8.0")]
    public async Task Robots_txt_is_open_and_only_disallows_AI_and_scraper_crawlers(string userAgent)
    {
        await using var server = new ScoreMapServer { BrowserAppFolder = _browserApp };
        using var client = server.CreateClient();
        client.DefaultRequestHeaders.UserAgent.ParseAdd(userAgent);

        using var response = await client.GetAsync("/robots.txt", TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("text/plain", response.Content.Headers.ContentType?.MediaType);
        Assert.Equal("noindex, nofollow, noarchive", Assert.Single(response.Headers.GetValues("X-Robots-Tag")));
        var robots = await response.Content.ReadAsStringAsync(TestContext.Current.CancellationToken);
        foreach (var crawler in new[] { "GPTBot", "ClaudeBot", "CCBot", "Bytespider", "PerplexityBot" })
            Assert.Contains($"User-agent: {crawler}\nDisallow: /\n", robots);
        Assert.Contains("User-agent: *\nDisallow:\n", robots);
        Assert.DoesNotContain("User-agent: Googlebot", robots);
        Assert.DoesNotContain("User-agent: bingbot", robots);
    }

    [Theory]
    [InlineData("GET", "/", "Mozilla/5.0 (compatible; Googlebot/2.1)")]
    [InlineData("GET", "/api/leagues", "GoogleOther/1.0")]
    [InlineData("POST", "/hubs/games/negotiate?negotiateVersion=1", "ChatGPT-User/1.0")]
    [InlineData("GET", "/hubs/games", "ExampleBot/1.0")]
    [InlineData("GET", "/assets/index-abc123.js", "ExampleCrAwLeR/1.0")]
    [InlineData("GET", "/games/401872965", "ExampleSpider/1.0")]
    public async Task Crawlers_get_a_plain_forbidden_response_on_every_route(string method, string path, string userAgent)
    {
        await using var server = new ScoreMapServer { BrowserAppFolder = _browserApp };
        using var client = server.CreateClient();
        using var request = new HttpRequestMessage(new HttpMethod(method), path);
        request.Headers.UserAgent.ParseAdd(userAgent);

        using var response = await client.SendAsync(request, TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
        Assert.Equal("text/plain", response.Content.Headers.ContentType?.MediaType);
        Assert.Equal("noindex, nofollow, noarchive", Assert.Single(response.Headers.GetValues("X-Robots-Tag")));
        Assert.Contains("User-Agent", response.Headers.Vary);
    }

    [Theory]
    [InlineData(Safari)]
    [InlineData(Safari + " facebookexternalhit/1.1 Facebot Twitterbot/1.0")]
    [InlineData("Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)")]
    [InlineData("Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)")]
    [InlineData("LinkedInBot/1.0")]
    [InlineData("Twitterbot/1.0")]
    [InlineData("curl/8.0")]
    [InlineData("Wget/1.21.3")]
    [InlineData("python-requests/2.32.0")]
    [InlineData("Mozilla/5.0 AppleWebKit/537.36 HeadlessChrome/149.0.0.0 Safari/537.36")]
    public async Task Viewers_tools_and_link_preview_fetchers_can_read_the_page(string userAgent)
    {
        await using var server = new ScoreMapServer { BrowserAppFolder = _browserApp };
        using var client = server.CreateClient();
        client.DefaultRequestHeaders.UserAgent.ParseAdd(userAgent);

        using var response = await client.GetAsync("/", TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(IndexHtml, await response.Content.ReadAsStringAsync(TestContext.Current.CancellationToken));
        Assert.Contains("User-Agent", response.Headers.Vary);
    }

    [Theory]
    [InlineData("/")]
    [InlineData("/?demo")]
    [InlineData("/index.html")]
    [InlineData("/games/401872965")]
    public async Task Shared_pages_give_preview_fetchers_absolute_page_and_image_urls(string path)
    {
        File.WriteAllText(Path.Combine(_browserApp, "index.html"), """
            <!doctype html><title>ScoreMap</title>
            <meta property="og:url" content="__SCOREMAP_PAGE_URL__" />
            <meta property="og:image" content="__SCOREMAP_SITE_ROOT__icon-512.png" />
            """);
        await using var server = new ScoreMapServer { BrowserAppFolder = _browserApp };
        using var client = server.CreateClient(new() { BaseAddress = new Uri("https://scoremap.example") });
        client.DefaultRequestHeaders.UserAgent.ParseAdd("LinkedInBot/1.0");

        using var response = await client.GetAsync(path, TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var html = await response.Content.ReadAsStringAsync(TestContext.Current.CancellationToken);
        Assert.Contains($"property=\"og:url\" content=\"https://scoremap.example{path}\"", html);
        Assert.Contains("property=\"og:image\" content=\"https://scoremap.example/icon-512.png\"", html);
    }

    [Theory]
    [InlineData("br, gzip", "br")]
    [InlineData("gzip, deflate, br, zstd", "br")]
    [InlineData("gzip", "gzip")]
    [InlineData("br;q=0, gzip", "gzip")]
    [InlineData("*", "br")]
    [InlineData("*, br;q=0", "gzip")]
    public async Task A_built_file_is_sent_compressed_in_the_best_encoding_the_browser_accepts(string acceptEncoding, string encoding)
    {
        await using var server = new ScoreMapServer { BrowserAppFolder = _browserApp };
        using var client = server.CreateClient();
        client.DefaultRequestHeaders.TryAddWithoutValidation("Accept-Encoding", acceptEncoding);

        using var response = await client.GetAsync("/assets/index-abc123.js", TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal([encoding], response.Content.Headers.ContentEncoding);
        Assert.Equal("text/javascript", response.Content.Headers.ContentType?.MediaType);
        Assert.Contains("Accept-Encoding", response.Headers.Vary);
        Assert.Equal(Script, await DecompressAsync(response, encoding));
    }

    [Theory]
    [InlineData(null)]
    [InlineData("identity")]
    [InlineData("br;q=0, gzip;q=0")]
    [InlineData("deflate")]
    public async Task A_built_file_is_sent_as_it_is_to_a_browser_that_accepts_no_compression_the_build_made(string? acceptEncoding)
    {
        await using var server = new ScoreMapServer { BrowserAppFolder = _browserApp };
        using var client = server.CreateClient();
        if (acceptEncoding is not null)
            client.DefaultRequestHeaders.TryAddWithoutValidation("Accept-Encoding", acceptEncoding);

        using var response = await client.GetAsync("/assets/index-abc123.js", TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Empty(response.Content.Headers.ContentEncoding);
        Assert.Contains("Accept-Encoding", response.Headers.Vary);
        Assert.Equal(Script, await response.Content.ReadAsStringAsync(TestContext.Current.CancellationToken));
    }

    [Fact]
    public async Task A_compressed_file_the_browser_already_has_is_not_sent_again()
    {
        await using var server = new ScoreMapServer { BrowserAppFolder = _browserApp };
        using var client = server.CreateClient();
        client.DefaultRequestHeaders.TryAddWithoutValidation("Accept-Encoding", "br");
        using var first = await client.GetAsync("/assets/index-abc123.js", TestContext.Current.CancellationToken);
        using var again = new HttpRequestMessage(HttpMethod.Get, "/assets/index-abc123.js");
        again.Headers.IfNoneMatch.Add(first.Headers.ETag!);

        using var response = await client.SendAsync(again, TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.NotModified, response.StatusCode);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("br, gzip")]
    public async Task Browsers_keep_a_hashed_built_file_for_a_year_without_checking_it(string? acceptEncoding)
    {
        await using var server = new ScoreMapServer { BrowserAppFolder = _browserApp };
        using var client = server.CreateClient();
        if (acceptEncoding is not null)
            client.DefaultRequestHeaders.TryAddWithoutValidation("Accept-Encoding", acceptEncoding);

        using var response = await client.GetAsync("/assets/index-abc123.js", TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(CacheControlHeaderValue.Parse("public, max-age=31536000, immutable"), response.Headers.CacheControl);
    }

    [Theory]
    [InlineData("/")]
    [InlineData("/index.html")]
    [InlineData("/games/401872965")]
    [InlineData("/manifest.webmanifest")]
    public async Task Browsers_check_the_page_and_unhashed_files_on_every_visit_so_a_deploy_reaches_them(string path)
    {
        await using var server = new ScoreMapServer { BrowserAppFolder = _browserApp };

        using var response = await server.CreateClient().GetAsync(path, TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.True(response.Headers.CacheControl?.NoCache);
        Assert.Null(response.Headers.CacheControl?.MaxAge);
    }

    [Fact]
    public async Task Browsers_still_reach_the_games_hub_alongside_the_browser_app()
    {
        await using var server = new ScoreMapServer { BrowserAppFolder = _browserApp };
        server.Feed.SetScoreboard(Nfl, LiveGame(server.Clock, "401"));

        await using var client = await server.ConnectClientAsync();

        Assert.Single(await client.NextSnapshotAsync());
    }

    private static byte[] Compress(string text, Func<Stream, Stream> compressor)
    {
        using var output = new MemoryStream();
        using (var compressed = compressor(output))
            compressed.Write(System.Text.Encoding.UTF8.GetBytes(text));
        return output.ToArray();
    }

    private static async Task<string> DecompressAsync(HttpResponseMessage response, string encoding)
    {
        await using var body = await response.Content.ReadAsStreamAsync(TestContext.Current.CancellationToken);
        await using Stream decompressed = encoding == "br" ? new BrotliStream(body, CompressionMode.Decompress) : new GZipStream(body, CompressionMode.Decompress);
        using var reader = new StreamReader(decompressed);
        return await reader.ReadToEndAsync(TestContext.Current.CancellationToken);
    }
}
