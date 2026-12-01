namespace ScoreMap.Server.Hosting;

internal static class CrawlerDeterrence
{
    private const string RobotsPath = "/robots.txt";

    private static readonly string[] AiAndScraperCrawlers =
    [
        "Amazonbot", "Applebot-Extended", "Bytespider", "CCBot", "ChatGPT-User", "ClaudeBot",
        "Claude-SearchBot", "Claude-User", "cohere-ai", "Diffbot", "Google-Extended", "GPTBot",
        "meta-externalagent", "meta-externalfetcher", "OAI-SearchBot", "PerplexityBot", "Perplexity-User", "Scrapy",
    ];

    private static readonly HashSet<string> BlockedCrawlerProducts = new(
        [
            .. AiAndScraperCrawlers,
            "Applebot", "Baiduspider", "bingbot", "DuckDuckBot", "Googlebot", "GoogleOther",
            "Slurp", "Sogou", "YandexBot",
        ],
        StringComparer.OrdinalIgnoreCase);

    // iMessage previews can include Twitterbot alongside other products in the User-Agent.
    private static readonly HashSet<string> LinkPreviewProducts = new(
        ["Discordbot", "LinkedInBot", "Slackbot", "Slackbot-LinkExpanding", "Twitterbot"],
        StringComparer.OrdinalIgnoreCase);

    private static readonly string[] CrawlerMarkers = ["bot", "crawler", "spider"];

    private static readonly string RobotsTxt =
        string.Concat(AiAndScraperCrawlers.Select(crawler => $"User-agent: {crawler}\nDisallow: /\n\n"))
        + "User-agent: *\nDisallow:\n";

    public static void UseCrawlerDeterrence(this WebApplication app)
    {
        app.Use((context, next) =>
        {
            var isRobotsTxt = context.Request.Path == RobotsPath;
            context.Response.OnStarting(() =>
            {
                context.Response.Headers["X-Robots-Tag"] = "noindex, nofollow, noarchive";
                if (!isRobotsTxt)
                    context.Response.Headers.Append("Vary", "User-Agent");
                return Task.CompletedTask;
            });

            if (!isRobotsTxt && ShouldBlockUserAgent(context.Request.Headers.UserAgent.ToString()))
                return Results.Text("Forbidden", "text/plain", statusCode: StatusCodes.Status403Forbidden)
                    .ExecuteAsync(context);

            return next(context);
        });

        app.MapMethods(RobotsPath, [HttpMethods.Get, HttpMethods.Head], () => Results.Text(RobotsTxt, "text/plain"));
    }

    private static bool ShouldBlockUserAgent(string userAgent)
    {
        var products = userAgent.Split([' ', '\t', '(', ')', ';', ','], StringSplitOptions.RemoveEmptyEntries)
            .Select(product => product.Split('/', 2)[0])
            .ToArray();
        return products.Any(BlockedCrawlerProducts.Contains)
            || (!products.Any(LinkPreviewProducts.Contains)
                && CrawlerMarkers.Any(marker => userAgent.Contains(marker, StringComparison.OrdinalIgnoreCase)));
    }
}
