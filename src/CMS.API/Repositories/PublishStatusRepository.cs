using System.Data.Common;
using CMS.API.Data;
using CMS.API.Models;
using CMS.API.Services;
using Dapper;

namespace CMS.API.Repositories;

public class PublishStatusRepository(IDbConnectionFactory db, IRowAuditWriter audit) : IPublishStatusRepository
{
    private const string Table = "PublishStatus";

    private const string SelectSql =
        "SELECT pkid, Description, IsDraft, IsPublished, IsDiscontinued FROM PublishStatus";

    /// <summary>The PublishStatus columns, in table order, for RowAudit.</summary>
    private sealed class AuditRow
    {
        public byte Pkid { get; set; }
        public string Description { get; set; } = "";
        public bool IsDraft { get; set; }
        public bool IsPublished { get; set; }
        public bool IsDiscontinued { get; set; }
    }

    private static Task<AuditRow?> ReadAuditRowAsync(DbConnection connection, DbTransaction transaction, int? pkid) =>
        AuditSnapshot.ReadAsync<AuditRow>(connection, transaction, Table, "pkid = @pkid", new { pkid });

    public async Task<IEnumerable<PublishStatus>> QueryAsync(PublishStatusQuery query)
    {
        await using var connection = await db.OpenAsync();
        return await connection.QueryAsync<PublishStatus>($"""
            {SelectSql}
            WHERE (@Keyword IS NULL OR Description LIKE @Keyword)
              AND (@IsDraft IS NULL OR IsDraft = @IsDraft)
              AND (@IsPublished IS NULL OR IsPublished = @IsPublished)
              AND (@IsDiscontinued IS NULL OR IsDiscontinued = @IsDiscontinued)
            ORDER BY pkid
            """,
            new
            {
                Keyword = SqlHelper.ToLikePattern(query.Keyword),
                query.IsDraft,
                query.IsPublished,
                query.IsDiscontinued,
            });
    }

    public async Task<PublishStatus?> GetAsync(int pkid)
    {
        await using var connection = await db.OpenAsync();
        return await connection.QuerySingleOrDefaultAsync<PublishStatus>(
            $"{SelectSql} WHERE pkid = @pkid", new { pkid });
    }

    public async Task CreateAsync(PublishStatusRequest request)
    {
        await using var connection = await db.OpenAsync();
        await using var transaction = await connection.BeginTransactionAsync();
        // pkid is not an IDENTITY column.
        await connection.ExecuteAsync("""
            INSERT INTO PublishStatus (pkid, Description, IsDraft, IsPublished, IsDiscontinued)
            VALUES (@Pkid, @Description, @IsDraft, @IsPublished, @IsDiscontinued)
            """, request, transaction);
        var row = await ReadAuditRowAsync(connection, transaction, request.Pkid);
        await audit.LogInsertAsync(Table, row!, connection, transaction);
        await transaction.CommitAsync();
    }

    public async Task<bool> UpdateAsync(PublishStatusRequest request)
    {
        await using var connection = await db.OpenAsync();
        await using var transaction = await connection.BeginTransactionAsync();
        var before = await ReadAuditRowAsync(connection, transaction, request.Pkid);
        if (before is null)
            return false;

        await connection.ExecuteAsync("""
            UPDATE PublishStatus
            SET Description = @Description, IsDraft = @IsDraft,
                IsPublished = @IsPublished, IsDiscontinued = @IsDiscontinued
            WHERE pkid = @Pkid
            """, request, transaction);
        var after = await ReadAuditRowAsync(connection, transaction, request.Pkid);
        await audit.LogUpdateAsync(Table, before, after!, connection, transaction);
        await transaction.CommitAsync();
        return true;
    }

    public async Task<bool> DeleteAsync(int pkid)
    {
        await using var connection = await db.OpenAsync();
        await using var transaction = await connection.BeginTransactionAsync();
        var row = await ReadAuditRowAsync(connection, transaction, pkid);
        if (row is null)
            return false;

        await connection.ExecuteAsync("DELETE FROM PublishStatus WHERE pkid = @pkid", new { pkid }, transaction);
        await audit.LogDeleteAsync(Table, row, connection, transaction);
        await transaction.CommitAsync();
        return true;
    }
}
