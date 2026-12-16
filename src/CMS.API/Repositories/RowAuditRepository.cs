using CMS.API.Data;
using CMS.API.Models;
using Dapper;

namespace CMS.API.Repositories;

public interface IRowAuditRepository
{
    /// <summary>The record's RowAudit rows, newest first.</summary>
    Task<IEnumerable<RowAuditRecord>> GetHistoryAsync(string tableName, int pkid);
}

/// <summary>Reads RowAudit; <see cref="Services.IRowAuditWriter"/> writes it.</summary>
public class RowAuditRepository(IDbConnectionFactory db) : IRowAuditRepository
{
    public async Task<IEnumerable<RowAuditRecord>> GetHistoryAsync(string tableName, int pkid)
    {
        await using var connection = await db.OpenAsync();
        // pkid breaks ties: rows written in the same request share a DateTime.
        return await connection.QueryAsync<RowAuditRecord>("""
            SELECT [DateTime], UserName, ActionType, ActionDesc
            FROM RowAudit
            WHERE TableName = @tableName AND PrimaryKeyValues = @pkid
            ORDER BY [DateTime] DESC, pkid DESC
            """,
            new
            {
                // TableName is varchar: sent as varchar so the comparison needs no conversion.
                tableName = new DbString { Value = tableName, IsAnsi = true, Length = 50 },
                pkid = pkid.ToString(System.Globalization.CultureInfo.InvariantCulture),
            });
    }
}
