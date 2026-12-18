using System.Text.Json.Serialization;

namespace Kontorfish.Api.Features.Health.GetHealth;

[JsonConverter(typeof(JsonStringEnumConverter<HealthStatus>))]
public enum HealthStatus
{
    [JsonStringEnumMemberName("healthy")]
    Healthy,

    [JsonStringEnumMemberName("unhealthy")]
    Unhealthy,
}

public sealed record GetHealthResponse(
    HealthStatus Status,
    bool DatabaseReachable,
    bool MigrationsApplied,
    string Version);
