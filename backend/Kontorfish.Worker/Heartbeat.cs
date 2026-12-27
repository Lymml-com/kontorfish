namespace Kontorfish.Worker;

/// <summary>
/// Tells the container's health check that the worker still does its work: a file that is written after every check that
/// worked. The worker has no port to ask.
/// </summary>
public sealed class Heartbeat(IConfiguration configuration)
{
    /// <summary>Path of the file. Set by the image; without it, nothing is written.</summary>
    public const string FileKey = "Kontorfish:WorkerHeartbeatFile";

    private readonly string? _file = configuration[FileKey];

    public async Task BeatAsync(CancellationToken cancellationToken)
    {
        if (!string.IsNullOrEmpty(_file))
        {
            await File.WriteAllTextAsync(_file, "", cancellationToken);
            File.SetLastWriteTimeUtc(_file, DateTime.UtcNow);
        }
    }
}
