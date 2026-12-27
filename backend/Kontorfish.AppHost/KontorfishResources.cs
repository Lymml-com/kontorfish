namespace Kontorfish.AppHost;

/// <summary>Names of the AppHost's resources and switches, shared with the integration tests.</summary>
public static class KontorfishResources
{
    public const string Postgres = "postgres";

    /// <summary>Also the API's connection string name (<c>DatabaseRegistration.ConnectionStringName</c>).</summary>
    public const string Database = "kontorfish";

    public const string MigrationsBundle = "migrations-bundle";
    public const string Migrations = "migrations";
    public const string Api = "api";
    public const string Worker = "worker";
    public const string Web = "web";

    /// <summary>Set to <c>false</c> to leave out the web resource (ADR 0006).</summary>
    public const string IncludeWebKey = "Kontorfish:IncludeWeb";
}
