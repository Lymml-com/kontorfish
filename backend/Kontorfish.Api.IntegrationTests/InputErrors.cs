using System.Text.Json;

namespace Kontorfish.Api.IntegrationTests;

/// <summary>Reads the errors of a 400 for invalid input (ADR 0014).</summary>
internal static class InputErrors
{
    /// <summary>Checks the parts that every such answer has and returns each error as <c>pointer code params</c>.</summary>
    public static async Task<IReadOnlyList<string>> ReadAsync(HttpResponseMessage response, CancellationToken ct)
    {
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
        var problem = await response.Content.ReadFromJsonAsync<JsonElement>(ct);
        Assert.Equal(400, problem.GetProperty("status").GetInt32());
        Assert.NotEqual("", problem.GetProperty("title").GetString());
        return [.. problem.GetProperty("errors").EnumerateArray().Select(Describe)];
    }

    private static string Describe(JsonElement error)
    {
        Assert.False(string.IsNullOrWhiteSpace(error.GetProperty("detail").GetString()));
        return $"{error.GetProperty("pointer").GetString()} {error.GetProperty("code").GetString()} {error.GetProperty("params").GetRawText()}";
    }
}
