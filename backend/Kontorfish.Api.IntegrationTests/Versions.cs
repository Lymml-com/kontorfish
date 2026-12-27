using System.Text.Json;

namespace Kontorfish.Api.IntegrationTests;

/// <summary>Sends the version that an edit or deletion needs (ADR 0016), read from the path it goes to.</summary>
internal static class Versions
{
    /// <summary>The current version, or 0 if the User can't reach what the path stands for.</summary>
    public static async Task<uint> ReadAsync(HttpClient browser, Uri path, CancellationToken ct)
    {
        using var response = await browser.GetAsync(path, ct);
        return response.IsSuccessStatusCode
            ? (await response.Content.ReadFromJsonAsync<JsonElement>(ct)).GetProperty("version").GetUInt32()
            : 0;
    }

    /// <param name="version">The version to edit, or <c>null</c> for the current one.</param>
    public static async Task<HttpResponseMessage> PutAsync(
        HttpClient browser, Uri path, object input, uint? version, CancellationToken ct)
    {
        var body = JsonSerializer.SerializeToNode(input, JsonSerializerOptions.Web)!.AsObject();
        body["version"] = version ?? await ReadAsync(browser, path, ct);
        return await browser.PutAsJsonAsync(path, body, ct);
    }

    /// <param name="version">The version to delete, or <c>null</c> for the current one.</param>
    public static async Task<HttpResponseMessage> DeleteAsync(
        HttpClient browser, Uri path, uint? version, CancellationToken ct)
    {
        version ??= await ReadAsync(browser, path, ct);
        return await browser.DeleteAsync(new Uri($"{path}?version={version}", UriKind.Relative), ct);
    }
}
