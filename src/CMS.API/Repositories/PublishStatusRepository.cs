using CMS.API.Data;
using CMS.API.Models;
using Dapper;

namespace CMS.API.Repositories;

public class PublishStatusRepository(IDbConnectionFactory db) : IPublishStatusRepository
{
    private const string SelectSql =
        "SELECT pkid, Description, IsDraft, IsPublished, IsDiscontinued FROM PublishStatus";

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
        // pkid is not an IDENTITY column.
        await connection.ExecuteAsync("""
            INSERT INTO PublishStatus (pkid, Description, IsDraft, IsPublished, IsDiscontinued)
            VALUES (@Pkid, @Description, @IsDraft, @IsPublished, @IsDiscontinued)
            """, request);
    }

    public async Task<bool> UpdateAsync(PublishStatusRequest request)
    {
        await using var connection = await db.OpenAsync();
        return await connection.ExecuteAsync("""
            UPDATE PublishStatus
            SET Description = @Description, IsDraft = @IsDraft,
                IsPublished = @IsPublished, IsDiscontinued = @IsDiscontinued
            WHERE pkid = @Pkid
            """, request) > 0;
    }

    public async Task<bool> DeleteAsync(int pkid)
    {
        await using var connection = await db.OpenAsync();
        return await connection.ExecuteAsync(
            "DELETE FROM PublishStatus WHERE pkid = @pkid", new { pkid }) > 0;
    }
}
