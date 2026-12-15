using CMS.API.Data;
using CMS.API.Models;
using Dapper;

namespace CMS.API.Repositories;

public class PartnerRepository(IDbConnectionFactory db) : IPartnerRepository
{
    private const string SelectSql = """
        SELECT pkid, Name, AppKey, NameOnPartnerMenu, NameOnCourseDetailPage, DisplayOrder, ImageFilename
        FROM Partner
        """;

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
        return await connection.QuerySingleAsync<short>("""
            INSERT INTO Partner (Name, AppKey, NameOnPartnerMenu, NameOnCourseDetailPage, DisplayOrder, ImageFilename)
            VALUES (@Name, @AppKey, @NameOnPartnerMenu, @NameOnCourseDetailPage, @DisplayOrder, @ImageFilename);
            SELECT CAST(SCOPE_IDENTITY() AS smallint);
            """, Parameters(request));
    }

    public async Task<bool> UpdateAsync(PartnerRequest request)
    {
        await using var connection = await db.OpenAsync();
        return await connection.ExecuteAsync("""
            UPDATE Partner
            SET Name = @Name, AppKey = @AppKey, NameOnPartnerMenu = @NameOnPartnerMenu,
                NameOnCourseDetailPage = @NameOnCourseDetailPage, DisplayOrder = @DisplayOrder,
                ImageFilename = @ImageFilename
            WHERE pkid = @Pkid
            """, Parameters(request)) > 0;
    }

    public async Task<bool> DeleteAsync(int pkid)
    {
        await using var connection = await db.OpenAsync();
        return await connection.ExecuteAsync("DELETE FROM Partner WHERE pkid = @pkid", new { pkid }) > 0;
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
