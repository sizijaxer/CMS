using System.Collections.Concurrent;
using System.Data.Common;
using Dapper;

namespace CMS.API.Data;

/// <summary>
/// Reads one table row into a class whose properties are the table's columns, in table order, for
/// <see cref="Services.IRowAuditWriter"/>: its first string property is the first string column and an Update lists
/// changed property names, so the class must name the columns exactly and hold nothing else.
/// </summary>
public static class AuditSnapshot
{
    private static readonly ConcurrentDictionary<Type, string> Columns = new();

    /// <summary>
    /// SELECTs <typeparamref name="T"/>'s columns from <paramref name="table"/> WHERE <paramref name="where"/>, inside
    /// the caller's transaction, with an update lock so the row cannot change between this read and the write.
    /// </summary>
    public static Task<T?> ReadAsync<T>(
        DbConnection connection, DbTransaction transaction, string table, string where, object param) =>
        connection.QuerySingleOrDefaultAsync<T>(
            $"SELECT {ColumnList<T>()} FROM [{table}] WITH (UPDLOCK, HOLDLOCK) WHERE {where}", param, transaction);

    private static string ColumnList<T>() => Columns.GetOrAdd(typeof(T), type =>
        string.Join(", ", type.GetProperties().Select(p => $"[{p.Name}]")));
}
