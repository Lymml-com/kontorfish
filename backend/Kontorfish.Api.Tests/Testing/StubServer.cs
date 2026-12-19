using System.Collections.Concurrent;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Logging;

namespace Kontorfish.Api.Tests.Testing;

/// <summary>A local HTTP server that stands in for another process and records the requests it gets.</summary>
internal sealed class StubServer : IAsyncDisposable
{
    private readonly WebApplication _app;
    private readonly ConcurrentQueue<(string Protocol, string Host, string Path)> _requests = new();

    private StubServer(string body)
    {
        var builder = WebApplication.CreateSlimBuilder();
        builder.WebHost.UseUrls("http://127.0.0.1:0");
        builder.Logging.ClearProviders();
        _app = builder.Build();
        _app.Run(context =>
        {
            _requests.Enqueue((
                context.Request.Headers["X-Forwarded-Proto"].ToString(), context.Request.Host.Value!, context.Request.Path + context.Request.QueryString));
            return context.Response.WriteAsync(body);
        });
    }

    public string Url => _app.Urls.Single();

    public IReadOnlyCollection<(string Protocol, string Host, string Path)> Requests => _requests;

    /// <summary>Starts a server that answers every request with <paramref name="body"/>.</summary>
    public static async Task<StubServer> StartAsync(string body, CancellationToken ct)
    {
        var server = new StubServer(body);
        await server._app.StartAsync(ct);
        return server;
    }

    public ValueTask DisposeAsync() => _app.DisposeAsync();
}
