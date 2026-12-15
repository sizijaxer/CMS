using CMS.API.Data;
using CMS.API.Models;
using Dapper;

namespace CMS.API.Repositories;

public class CourseGroupRepository(IDbConnectionFactory db) : ICourseGroupRepository
{
    private const string SelectSql = """
        SELECT g.pkid, g.Description,
               (SELECT COUNT(*) FROM Course c WHERE c.CourseGroup_pkid = g.pkid) AS CourseCount,
               (SELECT COUNT(*) FROM PartnerCourseGroup p WHERE p.CourseGroup_pkid = g.pkid) AS PartnerCourseGroupCount
        FROM CourseGroup g
        """;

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
        return await connection.QuerySingleAsync<short>("""
            INSERT INTO CourseGroup (Description) VALUES (@Description);
            SELECT CAST(SCOPE_IDENTITY() AS smallint);
            """, request);
    }

    public async Task<bool> UpdateAsync(CourseGroupRequest request)
    {
        await using var connection = await db.OpenAsync();
        return await connection.ExecuteAsync(
            "UPDATE CourseGroup SET Description = @Description WHERE pkid = @Pkid", request) > 0;
    }

    public async Task<CourseGroupDeleteResult> DeleteAsync(int pkid)
    {
        await using var connection = await db.OpenAsync();
        // HOLDLOCK keeps a course from being added between the check and the delete.
        var deleted = await connection.ExecuteAsync("""
            DELETE FROM CourseGroup
            WHERE pkid = @pkid
              AND NOT EXISTS (SELECT 1 FROM Course WITH (HOLDLOCK) WHERE CourseGroup_pkid = @pkid)
              AND NOT EXISTS (SELECT 1 FROM PartnerCourseGroup WITH (HOLDLOCK) WHERE CourseGroup_pkid = @pkid)
            """, new { pkid });
        if (deleted > 0)
            return CourseGroupDeleteResult.Deleted;

        var exists = await connection.ExecuteScalarAsync<int>(
            "SELECT COUNT(*) FROM CourseGroup WHERE pkid = @pkid", new { pkid }) > 0;
        return exists ? CourseGroupDeleteResult.InUse : CourseGroupDeleteResult.NotFound;
    }
}
