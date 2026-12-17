using System.Data.Common;
using CMS.API.Data;
using CMS.API.Models;
using CMS.API.Services;
using Dapper;

namespace CMS.API.Repositories;

public class FeaturedPromoItemRepository(IDbConnectionFactory db, IRowAuditWriter audit) : IFeaturedPromoItemRepository
{
    private const string Table = "FeaturedPromoItem";

    private const string SelectSql = """
        SELECT f.pkid, f.ScheduleOn, f.TrainingCenter_pkid AS TrainingCenterPkid, f.Slot,
               f.Promotion_pkid AS PromotionPkid, p.PromoCode, f.Topic, f.Description
        FROM FeaturedPromoItem f
        JOIN Promotion2 p ON p.pkid = f.Promotion_pkid
        """;

    /// <summary>The FeaturedPromoItem columns, in table order, for RowAudit.</summary>
    private sealed class AuditRow
    {
        public int Pkid { get; set; }
        public DateOnly ScheduleOn { get; set; }
        public short TrainingCenter_pkid { get; set; }
        public byte Slot { get; set; }
        public int Promotion_pkid { get; set; }
        public string Topic { get; set; } = "";
        public string Description { get; set; } = "";
    }

    private static Task<AuditRow?> ReadAuditRowAsync(DbConnection connection, DbTransaction transaction, int? pkid) =>
        AuditSnapshot.ReadAsync<AuditRow>(connection, transaction, Table, "pkid = @pkid", new { pkid });

    public async Task<IEnumerable<FeaturedPromoItem>> QueryAsync(FeaturedPromoItemQuery query)
    {
        var weekOf = query.WeekOf!.Value;
        var monday = weekOf.AddDays(-(((int)weekOf.DayOfWeek + 6) % 7)); // DayOfWeek starts on Sunday
        var sunday = DateOnly.FromDayNumber(Math.Min(monday.DayNumber + 6, DateOnly.MaxValue.DayNumber));

        await using var connection = await db.OpenAsync();
        return await connection.QueryAsync<FeaturedPromoItem>($"""
            {SelectSql}
            WHERE f.TrainingCenter_pkid = @TrainingCenterPkid AND f.ScheduleOn BETWEEN @monday AND @sunday
            ORDER BY f.ScheduleOn, f.Slot
            """, new { query.TrainingCenterPkid, monday, sunday });
    }

    public async Task<FeaturedPromoItem?> GetAsync(int id)
    {
        await using var connection = await db.OpenAsync();
        return await connection.QuerySingleOrDefaultAsync<FeaturedPromoItem>(
            $"{SelectSql} WHERE f.pkid = @id", new { id });
    }

    public async Task<int> CreateAsync(FeaturedPromoItemCreateRequest request)
    {
        await using var connection = await db.OpenAsync();
        await using var transaction = await connection.BeginTransactionAsync();
        var pkid = await connection.ExecuteScalarAsync<int>("""
            INSERT INTO FeaturedPromoItem (ScheduleOn, TrainingCenter_pkid, Slot, Promotion_pkid, Topic, Description)
            VALUES (@ScheduleOn, @TrainingCenterPkid, @Slot, @PromotionPkid, @Topic, @Description);
            SELECT CAST(SCOPE_IDENTITY() AS int);
            """, request, transaction);
        var row = await ReadAuditRowAsync(connection, transaction, pkid);
        await audit.LogInsertAsync(Table, row!, connection, transaction);
        await transaction.CommitAsync();
        return pkid;
    }

    public async Task<bool> UpdateAsync(FeaturedPromoItemUpdateRequest request)
    {
        await using var connection = await db.OpenAsync();
        await using var transaction = await connection.BeginTransactionAsync();
        var before = await ReadAuditRowAsync(connection, transaction, request.Pkid);
        if (before is null)
            return false;

        await connection.ExecuteAsync("""
            UPDATE FeaturedPromoItem
            SET Promotion_pkid = @PromotionPkid, Topic = @Topic, Description = @Description
            WHERE pkid = @Pkid
            """, request, transaction);
        var after = await ReadAuditRowAsync(connection, transaction, request.Pkid);
        await audit.LogUpdateAsync(Table, before, after!, connection, transaction);
        await transaction.CommitAsync();
        return true;
    }

    /// <summary>A swap changes two rows: each gets its own RowAudit Update row.</summary>
    public async Task<bool> MoveAsync(int id, byte slot)
    {
        await using var connection = await db.OpenAsync();
        await using var transaction = await connection.BeginTransactionAsync();
        var moved = await ReadAuditRowAsync(connection, transaction, id);
        if (moved is null)
            return false;
        var displaced = await AuditSnapshot.ReadAsync<AuditRow>(
            connection, transaction, Table,
            "ScheduleOn = @ScheduleOn AND TrainingCenter_pkid = @TrainingCenter_pkid AND Slot = @slot AND pkid <> @Pkid",
            new { moved.ScheduleOn, moved.TrainingCenter_pkid, slot, moved.Pkid });

        // One statement, so the unique index on date, center and slot never sees the swap half done.
        await connection.ExecuteAsync("""
            UPDATE f
            SET Slot = CASE WHEN f.pkid = moved.pkid THEN @slot ELSE moved.Slot END
            FROM FeaturedPromoItem f
            JOIN FeaturedPromoItem moved
              ON moved.ScheduleOn = f.ScheduleOn AND moved.TrainingCenter_pkid = f.TrainingCenter_pkid
            WHERE moved.pkid = @id AND (f.pkid = moved.pkid OR f.Slot = @slot)
            """, new { id, slot }, transaction);

        foreach (var before in displaced is null ? [moved] : new[] { moved, displaced })
        {
            var after = await ReadAuditRowAsync(connection, transaction, before.Pkid);
            await audit.LogUpdateAsync(Table, before, after!, connection, transaction);
        }

        await transaction.CommitAsync();
        return true;
    }

    public async Task<bool> DeleteAsync(int id)
    {
        await using var connection = await db.OpenAsync();
        await using var transaction = await connection.BeginTransactionAsync();
        var row = await ReadAuditRowAsync(connection, transaction, id);
        if (row is null)
            return false;

        await connection.ExecuteAsync("DELETE FROM FeaturedPromoItem WHERE pkid = @id", new { id }, transaction);
        await audit.LogDeleteAsync(Table, row, connection, transaction);
        await transaction.CommitAsync();
        return true;
    }
}
