using Kontorfish.Api.IntegrationTests.Features.Authentication;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.IntegrationTests.Common.Workspaces;

public sealed class SignUpWorkspaceTests(SharedApp sharedApp)
{
    [Fact]
    public async Task Signing_up_creates_a_Workspace_named_Personal_with_the_User_as_its_only_member()
    {
        var ct = TestContext.Current.CancellationToken;
        var app = await FirstUser.SignUpOnNewInstanceAsync(sharedApp, ct);

        await using var db = await Database.OpenAsync(app, ct);
        var user = await db.Users.SingleAsync(ct);
        var workspace = await db.Workspaces.Include(w => w.Members).SingleAsync(ct);
        Assert.Equal("Personal", workspace.Name);
        Assert.Equal(user.Id, Assert.Single(workspace.Members).UserId);
    }

    [Fact]
    public async Task Without_its_Workspace_the_User_is_not_created_either()
    {
        var ct = TestContext.Current.CancellationToken;
        var app = await sharedApp.GetNewInstanceAsync(ct);
        using var browser = KontorfishApp.CreateBrowser(app);
        await using var db = await Database.OpenAsync(app, ct);

        await db.Database.ExecuteSqlAsync($"""ALTER TABLE "Workspaces" ADD CONSTRAINT "RejectAll" CHECK (false)""", ct);
        try
        {
            using var failed = await FirstUser.PostSignUpAsync(browser, FirstUser.Email, FirstUser.Password, ct);
            Assert.Equal(HttpStatusCode.InternalServerError, failed.StatusCode);
        }
        finally
        {
            // The other tests share this database.
            await db.Database.ExecuteSqlAsync($"""ALTER TABLE "Workspaces" DROP CONSTRAINT "RejectAll" """, CancellationToken.None);
        }

        Assert.Empty(await db.Users.ToListAsync(ct));
        using var signUp = await FirstUser.PostSignUpAsync(browser, FirstUser.Email, FirstUser.Password, ct);
        Assert.Equal(HttpStatusCode.OK, signUp.StatusCode);
    }
}
