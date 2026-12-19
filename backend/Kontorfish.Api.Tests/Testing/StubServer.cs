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
    private readonly ConcurrentQueue<(string Host, string Path)> _requests = new();

    private StubServer(string body, int failures)
    {
        var builder = WebApplication.CreateSlimBuilder();
        builder.WebHost.UseUrls("http://127.0.0.1:0");
        builder.Logging.ClearProviders();
        _app = builder.Build();
        _app.Run(context =>
        {
            _requests.Enqueue((context.Request.Host.Value!, context.Request.Path + context.Request.QueryString));
            if (Interlocked.Decrement(ref failures) >= 0)
            {
                context.Response.StatusCode = StatusCodes.Status503ServiceUnavailable;
                return Task.CompletedTask;
            }

            return context.Response.WriteAsync(body);
        });
    }

    public string Url => _app.Urls.Single();

    public IReadOnlyCollection<(string Host, string Path)> Requests => _requests;

    /// <summary>Starts a server that answers the first <paramref name="failures"/> requests with 503 and then with <paramref name="body"/>.</summary>
    public static async Task<StubServer> StartAsync(string body, CancellationToken ct, int failures = 0)
    {
        var server = new StubServer(body, failures);
        await server._app.StartAsync(ct);
        return server;
    }

    /// <summary>Throws when the request doesn't arrive within 10 seconds.</summary>
    public async Task WaitForRequestAsync(string path, CancellationToken ct)
    {
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
        timeout.CancelAfter(TimeSpan.FromSeconds(10));
        while (!_requests.Any(r => r.Path == path))
        {
            await Task.Delay(TimeSpan.FromMilliseconds(20), timeout.Token);
        }
    }

    public ValueTask DisposeAsync() => _app.DisposeAsync();
}
