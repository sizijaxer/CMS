using System.Data.Common;
using CMS.API.Data;
using CMS.API.Models;
using CMS.API.Services;
using Dapper;

namespace CMS.API.Repositories;

public class CourseGroupRepository(IDbConnectionFactory db, IRowAuditWriter audit) : ICourseGroupRepository
{
    private const string Table = "CourseGroup";

    private const string SelectSql = """
        SELECT g.pkid, g.Description,
               (SELECT COUNT(*) FROM Course c WHERE c.CourseGroup_pkid = g.pkid) AS CourseCount,
               (SELECT COUNT(*) FROM PartnerCourseGroup p WHERE p.CourseGroup_pkid = g.pkid) AS PartnerCourseGroupCount
        FROM CourseGroup g
        """;

    /// <summary>The CourseGroup columns, in table order, for RowAudit.</summary>
    private sealed class AuditRow
    {
        public short Pkid { get; set; }
        public string Description { get; set; } = "";
    }

    private static Task<AuditRow?> ReadAuditRowAsync(DbConnection connection, DbTransaction transaction, int? pkid) =>
        AuditSnapshot.ReadAsync<AuditRow>(connection, transaction, Table, "pkid = @pkid", new { pkid });

    public async Task<IEnumerable<CourseGroup>> QueryAsync(CourseGroupQuery query)
    {
        await using var connection = await db.OpenAsync();
        return await connection.QueryAsync<CourseGroup>($"""
            {SelectSql}
            WHERE (@Keyword IS NULL OR g.Description LIKE @Keyword)
            ORDER BY g.pkid DESC
            """,
            new { Keyword = SqlHelper.ToLikePattern(query.Keyword) });
    }

    public async Task<CourseGroup?> GetAsync(int pkid)
    {
        await using var connection = await db.OpenAsync();
        return await connection.QuerySingleOrDefaultAsync<CourseGroup>(
            $"{SelectSql} WHERE g.pkid = @pkid", new { pkid });
    }

    public async Task<short> CreateAsync(CourseGroupRequest request)
    {
        await using var connection = await db.OpenAsync();
        await using var transaction = await connection.BeginTransactionAsync();
        var pkid = await connection.QuerySingleAsync<short>("""
            INSERT INTO CourseGroup (Description) VALUES (@Description);
            SELECT CAST(SCOPE_IDENTITY() AS smallint);
            """, request, transaction);
        var row = await ReadAuditRowAsync(connection, transaction, pkid);
        await audit.LogInsertAsync(Table, row!, connection, transaction);
        await transaction.CommitAsync();
        return pkid;
    }

    public async Task<bool> UpdateAsync(CourseGroupRequest request)
    {
        await using var connection = await db.OpenAsync();
        await using var transaction = await connection.BeginTransactionAsync();
        var before = await ReadAuditRowAsync(connection, transaction, request.Pkid);
        if (before is null)
            return false;

        await connection.ExecuteAsync(
            "UPDATE CourseGroup SET Description = @Description WHERE pkid = @Pkid", request, transaction);
        var after = await ReadAuditRowAsync(connection, transaction, request.Pkid);
        await audit.LogUpdateAsync(Table, before, after!, connection, transaction);
        await transaction.CommitAsync();
        return true;
    }

    public async Task<CourseGroupDeleteResult> DeleteAsync(int pkid)
    {
        await using var connection = await db.OpenAsync();
        await using var transaction = await connection.BeginTransactionAsync();
        var row = await ReadAuditRowAsync(connection, transaction, pkid);
        if (row is null)
            return CourseGroupDeleteResult.NotFound;

        // HOLDLOCK keeps a course from being added between the check and the delete.
        var deleted = await connection.ExecuteAsync("""
            DELETE FROM CourseGroup
            WHERE pkid = @pkid
              AND NOT EXISTS (SELECT 1 FROM Course WITH (HOLDLOCK) WHERE CourseGroup_pkid = @pkid)
              AND NOT EXISTS (SELECT 1 FROM PartnerCourseGroup WITH (HOLDLOCK) WHERE CourseGroup_pkid = @pkid)
            """, new { pkid }, transaction);
        if (deleted == 0)
            return CourseGroupDeleteResult.InUse;

        await audit.LogDeleteAsync(Table, row, connection, transaction);
        await transaction.CommitAsync();
        return CourseGroupDeleteResult.Deleted;
    }
}
