using System.Security.Cryptography;
using System.Text;
using System.Text.Encodings.Web;
using Microsoft.AspNetCore.Http.Extensions;
using Microsoft.Net.Http.Headers;

namespace ScoreMap.Server.Hosting;

internal static class BrowserApp
{
    private static readonly string[] PageMethods = [HttpMethods.Get, HttpMethods.Head];

    public static void UseBrowserApp(this WebApplication app)
    {
        app.UseDefaultFiles();
        app.UseStaticFiles();
        app.MapMethods("/index.html", PageMethods, ServePage);
        app.MapFallback(ServePage).WithMetadata(new HttpMethodMetadata(PageMethods));
    }

    private static async Task<IResult> ServePage(HttpContext context, IWebHostEnvironment environment)
    {
        var index = environment.WebRootFileProvider.GetFileInfo("index.html");
        if (!index.Exists)
            return Results.NotFound();

        using var reader = new StreamReader(index.CreateReadStream());
        var template = await reader.ReadToEndAsync(context.RequestAborted);
        var request = context.Request;
        var siteRoot = UriHelper.BuildAbsolute(request.Scheme, request.Host, request.PathBase, "/");
        var html = template
            .Replace("__SCOREMAP_SITE_ROOT__", HtmlEncoder.Default.Encode(siteRoot), StringComparison.Ordinal)
            .Replace("__SCOREMAP_PAGE_URL__", HtmlEncoder.Default.Encode(request.GetEncodedUrl()), StringComparison.Ordinal);

        var bytes = Encoding.UTF8.GetBytes(html);
        var entityTag = new EntityTagHeaderValue($"\"{Convert.ToHexString(SHA256.HashData(bytes))}\"");
        return Results.Bytes(bytes, "text/html; charset=utf-8", enableRangeProcessing: true,
            lastModified: index.LastModified, entityTag: entityTag);
    }
}
