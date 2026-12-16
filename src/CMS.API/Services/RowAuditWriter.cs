using System.Data.Common;
using System.Reflection;
using CMS.API.Data;
using Dapper;

namespace CMS.API.Services;

/// <summary>One RowAudit row, as <see cref="RowAuditWriter"/> builds it before inserting.</summary>
public record RowAuditEntry(
    string TableName, string UserName, string PrimaryKeyValues, string ActionType, string? ActionDesc, DateTime DateTime);

/// <summary>
/// Writes one RowAudit row per Insert / Update / Delete of any entity, read by reflection. Pass the repository's
/// connection and transaction to write the row in the same transaction as the change; otherwise it opens its own.
/// </summary>
public interface IRowAuditWriter
{
    /// <param name="description">The ActionDesc, instead of the entity's first string value.</param>
    Task LogInsertAsync<T>(
        string tableName, T entity, DbConnection? connection = null, DbTransaction? transaction = null,
        string? description = null)
        where T : class;

    /// <summary>Writes nothing, and returns false, when no compared property changed.</summary>
    Task<bool> LogUpdateAsync<T>(
        string tableName, T before, T after, DbConnection? connection = null, DbTransaction? transaction = null)
        where T : class;

    /// <param name="description">The ActionDesc, instead of the entity's first string value.</param>
    Task LogDeleteAsync<T>(
        string tableName, T entity, DbConnection? connection = null, DbTransaction? transaction = null,
        string? description = null)
        where T : class;
}

public class RowAuditWriter(IDbConnectionFactory connections, IHttpContextAccessor httpContext, TimeProvider time)
    : IRowAuditWriter
{
    public const string SystemUser = "system";
    public const int MaxActionDescLength = 1000;
    private const int MaxUserNameLength = 100;

    public Task LogInsertAsync<T>(
        string tableName, T entity, DbConnection? connection = null, DbTransaction? transaction = null,
        string? description = null) where T : class =>
        WriteAsync(BuildInsert(tableName, entity, description), connection, transaction);

    public async Task<bool> LogUpdateAsync<T>(
        string tableName, T before, T after, DbConnection? connection = null, DbTransaction? transaction = null)
        where T : class
    {
        var entry = BuildUpdate(tableName, before, after);
        if (entry.ActionDesc == "")
            return false;
        await WriteAsync(entry, connection, transaction);
        return true;
    }

    public Task LogDeleteAsync<T>(
        string tableName, T entity, DbConnection? connection = null, DbTransaction? transaction = null,
        string? description = null) where T : class =>
        WriteAsync(BuildDelete(tableName, entity, description), connection, transaction);

    // ---- building the row (public for the tests) ----

    public RowAuditEntry BuildInsert<T>(string tableName, T entity, string? description = null) where T : class =>
        NewEntry(tableName, entity, "Insert", description ?? FirstStringValue(entity));

    public RowAuditEntry BuildDelete<T>(string tableName, T entity, string? description = null) where T : class =>
        NewEntry(tableName, entity, "Delete", description ?? FirstStringValue(entity));

    /// <summary>ActionDesc lists the changed property names, comma-separated; "" when none changed.</summary>
    public RowAuditEntry BuildUpdate<T>(string tableName, T before, T after) where T : class
    {
        ArgumentNullException.ThrowIfNull(before);
        var changed = OrderedProperties(after.GetType())
            .Where(p => IsScalar(p.PropertyType) && !Equals(p.GetValue(before), p.GetValue(after)))
            .Select(p => p.Name);
        return NewEntry(tableName, after, "Update", string.Join(",", changed));
    }

    private RowAuditEntry NewEntry(string tableName, object entity, string actionType, string? actionDesc)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(tableName);
        ArgumentNullException.ThrowIfNull(entity);
        return new RowAuditEntry(
            tableName,
            CurrentUserName(),
            PrimaryKeyValue(entity),
            actionType,
            Truncate(actionDesc, MaxActionDescLength),
            time.GetLocalNow().DateTime);
    }

    /// <summary>The token's "name" claim (UserName at login); "sub" if it has none; "system" with no signed-in user.</summary>
    private string CurrentUserName()
    {
        var user = httpContext.HttpContext?.User;
        if (user?.Identity?.IsAuthenticated != true)
            return SystemUser;
        var name = user.FindFirst("name")?.Value;
        if (string.IsNullOrWhiteSpace(name))
            name = user.FindFirst("sub")?.Value;
        return string.IsNullOrWhiteSpace(name) ? SystemUser : Truncate(name, MaxUserNameLength)!;
    }

    private static string PrimaryKeyValue(object entity)
    {
        var pkid = entity.GetType().GetProperty(
                "pkid", BindingFlags.Public | BindingFlags.Instance | BindingFlags.IgnoreCase)
            ?? throw new InvalidOperationException($"{entity.GetType().Name} has no pkid property to audit.");
        return Convert.ToString(pkid.GetValue(entity), System.Globalization.CultureInfo.InvariantCulture) ?? "";
    }

    private static string? FirstStringValue(object entity) =>
        OrderedProperties(entity.GetType()).FirstOrDefault(p => p.PropertyType == typeof(string))?.GetValue(entity)
            as string;

    /// <summary>Readable public properties in declaration order, base class first (Course after CourseListItem).</summary>
    private static IEnumerable<PropertyInfo> OrderedProperties(Type type)
    {
        var hierarchy = new List<Type>();
        for (var t = type; t is not null && t != typeof(object); t = t.BaseType)
            hierarchy.Insert(0, t);
        return hierarchy.SelectMany(t => t
            .GetProperties(BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly)
            .Where(p => p.CanRead && p.GetIndexParameters().Length == 0)
            .OrderBy(p => p.MetadataToken));
    }

    /// <summary>Column-like values. Lists and nested lookups (Course.Partner, AppUser.Roles) are not compared.</summary>
    private static bool IsScalar(Type type)
    {
        type = Nullable.GetUnderlyingType(type) ?? type;
        return type.IsPrimitive || type.IsEnum || type == typeof(string) || type == typeof(decimal)
            || type == typeof(DateTime) || type == typeof(DateTimeOffset) || type == typeof(DateOnly)
            || type == typeof(TimeOnly) || type == typeof(TimeSpan) || type == typeof(Guid);
    }

    private static string? Truncate(string? value, int length) =>
        value is null || value.Length <= length ? value : value[..length];

    // ---- writing ----

    // ActionDesc is varchar(1000) in a Chinese_Taiwan (CP950) collation, where a Chinese character takes 2 bytes:
    // the CAST trims what is still too long instead of failing the insert.
    private const string InsertSql = """
        INSERT INTO RowAudit (TableName, UserName, PrimaryKeyValues, ActionType, ActionDesc, [DateTime])
        VALUES (@TableName, @UserName, @PrimaryKeyValues, @ActionType, CAST(@ActionDesc AS varchar(1000)), @DateTime)
        """;

    private async Task WriteAsync(RowAuditEntry entry, DbConnection? connection, DbTransaction? transaction)
    {
        if (connection is not null)
        {
            await connection.ExecuteAsync(InsertSql, entry, transaction);
            return;
        }

        await using var own = await connections.OpenAsync();
        await own.ExecuteAsync(InsertSql, entry);
    }
}
