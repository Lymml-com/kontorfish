using Kontorfish.Api.Common.Database;
using Kontorfish.Worker;

var builder = Host.CreateApplicationBuilder(args);

builder.AddServiceDefaults();
// Otherwise EF Core logs its queries every minute.
builder.Logging.AddFilter("Microsoft.EntityFrameworkCore", LogLevel.Warning);
builder.Services.AddKontorfishDatabase(builder.Configuration);
builder.Services.AddSingleton(TimeProvider.System);
builder.Services.AddSingleton<Heartbeat>();
builder.Services.AddHostedService<DueTransactionsWorker>();

await builder.Build().RunAsync();
