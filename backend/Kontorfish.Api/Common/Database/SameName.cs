using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Query.SqlExpressions;

namespace Kontorfish.Api.Common.Database;

/// <summary>When two names are the same: ignoring case and surrounding spaces (ADR 0018).</summary>
public static class SameName
{
    // Names the locale, because lower() alone may ignore letters such as Ü, depending on how the database was created.
    private const string Collation = "und-x-icu";

    /// <summary>
    /// What two names have in common if they are the same. In a query, it becomes the expression of the unique index, so that
    /// both decide alike; only the in-memory database of the unit tests runs this method.
    /// </summary>
    public static string KeyOf(string name) => name.Trim().ToLowerInvariant();

    public static void AddTo(ModelBuilder builder) =>
        builder.HasDbFunction(() => KeyOf(default!)).HasTranslation(arguments =>
            Function("lower", new CollateExpression(Function("btrim", arguments[0]), Collation)));

    private static SqlFunctionExpression Function(string name, SqlExpression argument) =>
        new(name, [argument], nullable: true, argumentsPropagateNullability: [true], typeof(string), argument.TypeMapping);
}
