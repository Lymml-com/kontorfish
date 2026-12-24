namespace Kontorfish.Api.IntegrationTests;

public sealed class AppHostTests
{
    [Fact]
    public async Task Integration_tests_run_without_the_web_app()
    {
        var ct = TestContext.Current.CancellationToken;
        await using var builder = await KontorfishApp.CreateBuilderAsync(ct);

        var names = builder.Resources.Select(r => r.Name).ToList();

        Assert.Contains(KontorfishResources.Api, names);
        Assert.Contains(KontorfishResources.Worker, names);
        Assert.DoesNotContain(KontorfishResources.Web, names);
    }
}
