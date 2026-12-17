using CMS.API.Data;
using CMS.API.Models;
using Dapper;

namespace CMS.API.Repositories;

public interface ITokenUsageRepository
{
    /// <summary>The daily usage rows that match, oldest date first.</summary>
    Task<IEnumerable<DailyTokenUsage>> QueryDailyAsync(TokenUsageQuery query);
}

public class TokenUsageRepository(IDbConnectionFactory db) : ITokenUsageRepository
{
    public async Task<IEnumerable<DailyTokenUsage>> QueryDailyAsync(TokenUsageQuery query)
    {
        await using var connection = await db.OpenAsync();
        return await connection.QueryAsync<DailyTokenUsage>("""
            SELECT UserId, UsageDate, Project, Model, InputTokens, CacheCreationTokens, CacheReadTokens, OutputTokens,
                   TotalInputTokens, CostUsd, HasUnpricedUsage
            FROM vTokenUsageDaily
            WHERE UsageDate BETWEEN @DateFrom AND @DateTo
              AND (@UserId IS NULL OR UserId = @UserId)
              AND (@Project IS NULL OR Project = @Project)
              AND (@Model IS NULL OR Model = @Model)
            ORDER BY UsageDate, UserId, Project, Model
            """, query);
    }
}
