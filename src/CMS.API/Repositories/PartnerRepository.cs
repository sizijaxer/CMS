using System.Data.Common;
using CMS.API.Data;
using CMS.API.Models;
using CMS.API.Services;
using Dapper;

namespace CMS.API.Repositories;

public class PartnerRepository(IDbConnectionFactory db, IRowAuditWriter audit) : IPartnerRepository
{
    private const string Table = "Partner";

    private const string SelectSql = """
        SELECT pkid, Name, AppKey, NameOnPartnerMenu, NameOnCourseDetailPage, DisplayOrder, ImageFilename
        FROM Partner
        """;

    /// <summary>The Partner columns, in table order, for RowAudit.</summary>
    private sealed class AuditRow
    {
        public short Pkid { get; set; }
        public string Name { get; set; } = "";
        public string AppKey { get; set; } = "";
        public string NameOnPartnerMenu { get; set; } = "";
        public string NameOnCourseDetailPage { get; set; } = "";
        public int DisplayOrder { get; set; }
        public string? ImageFilename { get; set; }
    }

    private static Task<AuditRow?> ReadAuditRowAsync(DbConnection connection, DbTransaction transaction, int? pkid) =>
        AuditSnapshot.ReadAsync<AuditRow>(connection, transaction, Table, "pkid = @pkid", new { pkid });

    public async Task<IEnumerable<Partner>> QueryAsync(PartnerQuery query)
    {
        await using var connection = await db.OpenAsync();
        return await connection.QueryAsync<Partner>($"""
            {SelectSql}
            WHERE (@Keyword IS NULL OR Name LIKE @Keyword OR AppKey LIKE @Keyword
                   OR NameOnPartnerMenu LIKE @Keyword OR NameOnCourseDetailPage LIKE @Keyword
                   OR ImageFilename LIKE @Keyword)
            ORDER BY DisplayOrder, pkid
            """,
            new { Keyword = SqlHelper.ToLikePattern(query.Keyword) });
    }

    public async Task<Partner?> GetAsync(int pkid)
    {
        await using var connection = await db.OpenAsync();
        return await connection.QuerySingleOrDefaultAsync<Partner>(
            $"{SelectSql} WHERE pkid = @pkid", new { pkid });
    }

    public async Task<short> CreateAsync(PartnerRequest request)
    {
        await using var connection = await db.OpenAsync();
        await using var transaction = await connection.BeginTransactionAsync();
        var pkid = await connection.QuerySingleAsync<short>("""
            INSERT INTO Partner (Name, AppKey, NameOnPartnerMenu, NameOnCourseDetailPage, DisplayOrder, ImageFilename)
            VALUES (@Name, @AppKey, @NameOnPartnerMenu, @NameOnCourseDetailPage, @DisplayOrder, @ImageFilename);
            SELECT CAST(SCOPE_IDENTITY() AS smallint);
            """, Parameters(request), transaction);
        var row = await ReadAuditRowAsync(connection, transaction, pkid);
        await audit.LogInsertAsync(Table, row!, connection, transaction);
        await transaction.CommitAsync();
        return pkid;
    }

    public async Task<bool> UpdateAsync(PartnerRequest request)
    {
        await using var connection = await db.OpenAsync();
        await using var transaction = await connection.BeginTransactionAsync();
        var before = await ReadAuditRowAsync(connection, transaction, request.Pkid);
        if (before is null)
            return false;

        await connection.ExecuteAsync("""
            UPDATE Partner
            SET Name = @Name, AppKey = @AppKey, NameOnPartnerMenu = @NameOnPartnerMenu,
                NameOnCourseDetailPage = @NameOnCourseDetailPage, DisplayOrder = @DisplayOrder,
                ImageFilename = @ImageFilename
            WHERE pkid = @Pkid
            """, Parameters(request), transaction);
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

        await connection.ExecuteAsync("DELETE FROM Partner WHERE pkid = @pkid", new { pkid }, transaction);
        await audit.LogDeleteAsync(Table, row, connection, transaction);
        await transaction.CommitAsync();
        return true;
    }

    /// <summary>AppKey and ImageFilename are varchar columns, so they are sent as varchar.</summary>
    private static object Parameters(PartnerRequest request) => new
    {
        request.Pkid,
        request.Name,
        AppKey = new DbString { Value = request.AppKey, IsAnsi = true, Length = 10 },
        request.NameOnPartnerMenu,
        request.NameOnCourseDetailPage,
        request.DisplayOrder,
        ImageFilename = new DbString { Value = request.ImageFilename, IsAnsi = true, Length = 50 },
    };
}
