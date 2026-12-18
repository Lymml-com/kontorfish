using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Endpoints;

var builder = WebApplication.CreateBuilder(args);

builder.AddServiceDefaults();
builder.Services.AddOpenApi();
builder.Services.AddKontorfishDatabase(builder.Configuration);

var app = builder.Build();

app.MapDefaultEndpoints();
app.MapDiscoveredEndpoints(typeof(Program).Assembly);

app.Run();
