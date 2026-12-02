using System.Security.Cryptography;
using System.Text;
using System.Text.Encodings.Web;
using Microsoft.AspNetCore.Http.Extensions;
using Microsoft.AspNetCore.StaticFiles;
using Microsoft.Extensions.FileProviders;
using Microsoft.Extensions.Primitives;
using Microsoft.Net.Http.Headers;

namespace ScoreMap.Server.Hosting;

internal static class BrowserApp
{
    private static readonly string[] PageMethods = [HttpMethods.Get, HttpMethods.Head];

    /// <summary>Vite's built files, each named with a hash of its content, so a new build never reuses a name.</summary>
    private static readonly PathString HashedAssets = "/assets";

    /// <summary>The compressed copies the build writes beside a text file (web/vite.config.ts), best first.</summary>
    private static readonly (string Encoding, string Suffix)[] Precompressed = [("br", ".br"), ("gzip", ".gz")];

    private const string ChosenEncoding = "ScoreMap.BrowserApp.Encoding";

    public static void UseBrowserApp(this WebApplication app)
    {
        app.UseDefaultFiles();
        var webRoot = app.Environment.WebRootFileProvider;
        app.Use((context, next) => ChoosePrecompressedFile(context, next, webRoot));
        app.UseStaticFiles(new StaticFileOptions
        {
            ContentTypeProvider = new PrecompressedContentTypes(),
            OnPrepareResponse = PrepareFileResponse,
        });
        app.MapMethods("/index.html", PageMethods, ServePage);
        app.MapFallback(ServePage).WithMetadata(new HttpMethodMetadata(PageMethods));
    }

    /// <summary>
    /// Sends a built file's Brotli or gzip copy in its place, when the browser accepts that encoding,
    /// and says the response varies by it whenever the file has a copy.
    /// </summary>
    private static Task ChoosePrecompressedFile(HttpContext context, RequestDelegate next, IFileProvider webRoot)
    {
        var request = context.Request;
        if ((!HttpMethods.IsGet(request.Method) && !HttpMethods.IsHead(request.Method)) || !request.Path.HasValue)
            return next(context);

        var copies = Precompressed.Where(copy => webRoot.GetFileInfo(request.Path + copy.Suffix).Exists).ToArray();
        if (copies.Length == 0)
            return next(context);

        context.Response.OnStarting(() =>
        {
            context.Response.Headers.Append(HeaderNames.Vary, HeaderNames.AcceptEncoding);
            return Task.CompletedTask;
        });
        var accepted = request.GetTypedHeaders().AcceptEncoding;
        foreach (var copy in copies)
        {
            if (!Accepts(accepted, copy.Encoding))
                continue;
            context.Items[ChosenEncoding] = copy.Encoding;
            request.Path += copy.Suffix;
            break;
        }
        return next(context);
    }

    /// <summary>Whether the Accept-Encoding header allows an encoding: named, or covered by *, with a quality above 0.</summary>
    private static bool Accepts(IList<StringWithQualityHeaderValue> accepted, string encoding)
    {
        var named = accepted.FirstOrDefault(value => StringSegment.Equals(value.Value, encoding, StringComparison.OrdinalIgnoreCase))
            ?? accepted.FirstOrDefault(value => value.Value == "*");
        return named is not null && (named.Quality ?? 1) > 0;
    }

    private static void PrepareFileResponse(StaticFileResponseContext file)
    {
        var context = file.Context;
        if (context.Items[ChosenEncoding] is string encoding)
            context.Response.Headers.ContentEncoding = encoding;
        // A hashed file never changes, so browsers keep it for a year; any other file (an icon, the
        // manifest) is checked each time, so a deploy reaches every viewer.
        context.Response.Headers.CacheControl = context.Request.Path.StartsWithSegments(HashedAssets)
            ? "public, max-age=31536000, immutable"
            : "no-cache";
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
        // Checked on every visit, so a deploy's new hashed file names reach the browser at once.
        context.Response.Headers.CacheControl = "no-cache";
        return Results.Bytes(bytes, "text/html; charset=utf-8", enableRangeProcessing: true,
            lastModified: index.LastModified, entityTag: entityTag);
    }

    /// <summary>A compressed copy is the same kind of file as the one it is a copy of.</summary>
    private sealed class PrecompressedContentTypes : IContentTypeProvider
    {
        private readonly FileExtensionContentTypeProvider _types = new();

        public bool TryGetContentType(string subpath, out string contentType)
        {
            foreach (var (_, suffix) in Precompressed)
                if (subpath.EndsWith(suffix, StringComparison.OrdinalIgnoreCase))
                    return _types.TryGetContentType(subpath[..^suffix.Length], out contentType!);
            return _types.TryGetContentType(subpath, out contentType!);
        }
    }
}
