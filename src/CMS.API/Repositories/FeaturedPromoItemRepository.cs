using CMS.API.Data;
using CMS.API.Models;
using Dapper;

namespace CMS.API.Repositories;

public class FeaturedPromoItemRepository(IDbConnectionFactory db) : IFeaturedPromoItemRepository
{
    private const string SelectSql = """
        SELECT f.pkid, f.ScheduleOn, f.TrainingCenter_pkid AS TrainingCenterPkid, f.Slot,
               f.Promotion_pkid AS PromotionPkid, p.PromoCode, f.Topic, f.Description
        FROM FeaturedPromoItem f
        JOIN Promotion2 p ON p.pkid = f.Promotion_pkid
        """;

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
        return await connection.ExecuteScalarAsync<int>("""
            INSERT INTO FeaturedPromoItem (ScheduleOn, TrainingCenter_pkid, Slot, Promotion_pkid, Topic, Description)
            VALUES (@ScheduleOn, @TrainingCenterPkid, @Slot, @PromotionPkid, @Topic, @Description);
            SELECT CAST(SCOPE_IDENTITY() AS int);
            """, request);
    }

    public async Task<bool> UpdateAsync(FeaturedPromoItemUpdateRequest request)
    {
        await using var connection = await db.OpenAsync();
        return await connection.ExecuteAsync("""
            UPDATE FeaturedPromoItem
            SET Promotion_pkid = @PromotionPkid, Topic = @Topic, Description = @Description
            WHERE pkid = @Pkid
            """, request) > 0;
    }

    public async Task<bool> MoveAsync(int id, byte slot)
    {
        await using var connection = await db.OpenAsync();
        // One statement, so the unique index on date, center and slot never sees the swap half done.
        return await connection.ExecuteAsync("""
            UPDATE f
            SET Slot = CASE WHEN f.pkid = moved.pkid THEN @slot ELSE moved.Slot END
            FROM FeaturedPromoItem f
            JOIN FeaturedPromoItem moved
              ON moved.ScheduleOn = f.ScheduleOn AND moved.TrainingCenter_pkid = f.TrainingCenter_pkid
            WHERE moved.pkid = @id AND (f.pkid = moved.pkid OR f.Slot = @slot)
            """, new { id, slot }) > 0;
    }

    public async Task<bool> DeleteAsync(int id)
    {
        await using var connection = await db.OpenAsync();
        return await connection.ExecuteAsync("DELETE FROM FeaturedPromoItem WHERE pkid = @id", new { id }) > 0;
    }
}
