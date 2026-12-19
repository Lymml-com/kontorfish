using Kontorfish.Api.Common.Authentication;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Endpoints;
using Kontorfish.Api.Common.Web;

var builder = WebApplication.CreateBuilder(args);

builder.AddServiceDefaults();
builder.Services.AddOpenApi();
builder.Services.AddKontorfishDatabase(builder.Configuration);
builder.Services.AddSessionKeys(builder.Configuration);
builder.Services.AddKontorfishAuthentication();
builder.Services.AddForwardedProtocol();
builder.Services.AddSsrForwarding();

var app = builder.Build();

app.MapDefaultEndpoints();
app.MapDiscoveredEndpoints(typeof(Program).Assembly);
app.MapIdentityEndpoints();
app.MapApiNotFound();
app.MapSsrForwarding(app.Configuration);

app.Run();
