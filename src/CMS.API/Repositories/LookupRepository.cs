using CMS.API.Data;
using CMS.API.Models;
using Dapper;

namespace CMS.API.Repositories;

public interface ILookupRepository
{
    Task<IEnumerable<AppRoleLookup>> GetAppRolesAsync();
    Task<IEnumerable<AppUserLookup>> GetAppUsersAsync();
    Task<IEnumerable<PublishStatusLookup>> GetPublishStatusesAsync();
    Task<IEnumerable<PartnerLookup>> GetPartnersAsync();
    Task<IEnumerable<CourseGroupLookup>> GetCourseGroupsAsync();
    Task<IEnumerable<CertificationLookup>> GetCertificationsAsync();
    Task<IEnumerable<JobCategoryLookup>> GetJobCategoriesAsync();
    Task<IEnumerable<TrainingCenterLookup>> GetTrainingCentersAsync();
    Task<IEnumerable<PromotionLookup>> GetPromotionsAsync(string? promoCode);
}

public class LookupRepository(IDbConnectionFactory db) : ILookupRepository
{
    public async Task<IEnumerable<AppRoleLookup>> GetAppRolesAsync()
    {
        await using var connection = await db.OpenAsync();
        return await connection.QueryAsync<AppRoleLookup>(
            "SELECT RoleId, RoleName FROM AppRole ORDER BY RoleId");
    }

    public async Task<IEnumerable<AppUserLookup>> GetAppUsersAsync()
    {
        await using var connection = await db.OpenAsync();
        return await connection.QueryAsync<AppUserLookup>(
            "SELECT UserId, UserName, IsActive FROM AppUser ORDER BY UserName, UserId");
    }

    public async Task<IEnumerable<PublishStatusLookup>> GetPublishStatusesAsync()
    {
        await using var connection = await db.OpenAsync();
        return await connection.QueryAsync<PublishStatusLookup>(
            "SELECT pkid, Description FROM PublishStatus ORDER BY pkid");
    }

    public async Task<IEnumerable<PartnerLookup>> GetPartnersAsync()
    {
        await using var connection = await db.OpenAsync();
        return await connection.QueryAsync<PartnerLookup>(
            "SELECT pkid, Name FROM Partner ORDER BY DisplayOrder, pkid");
    }

    public async Task<IEnumerable<CourseGroupLookup>> GetCourseGroupsAsync()
    {
        await using var connection = await db.OpenAsync();
        return await connection.QueryAsync<CourseGroupLookup>(
            "SELECT pkid, Description FROM CourseGroup ORDER BY pkid");
    }

    public async Task<IEnumerable<CertificationLookup>> GetCertificationsAsync()
    {
        await using var connection = await db.OpenAsync();
        return await connection.QueryAsync<CertificationLookup>("""
            SELECT x.pkid, RTRIM(x.Title) AS Title, p.Name AS PartnerName
            FROM Certification x
            JOIN Partner p ON p.pkid = x.Partner_pkid
            ORDER BY p.DisplayOrder, p.Name, x.Title
            """);
    }

    public async Task<IEnumerable<JobCategoryLookup>> GetJobCategoriesAsync()
    {
        await using var connection = await db.OpenAsync();
        return await connection.QueryAsync<JobCategoryLookup>(
            "SELECT pkid, Description FROM JobCategory ORDER BY pkid");
    }

    public async Task<IEnumerable<TrainingCenterLookup>> GetTrainingCentersAsync()
    {
        await using var connection = await db.OpenAsync();
        return await connection.QueryAsync<TrainingCenterLookup>(
            "SELECT pkid, Name FROM TrainingCenter ORDER BY DisplayOrder, pkid");
    }

    public async Task<IEnumerable<PromotionLookup>> GetPromotionsAsync(string? promoCode)
    {
        await using var connection = await db.OpenAsync();
        return await connection.QueryAsync<PromotionLookup>("""
            SELECT TOP 20 pkid, PromoCode, Topic
            FROM Promotion2
            WHERE @Pattern IS NULL OR PromoCode LIKE @Pattern
            ORDER BY CASE WHEN PromoCode = @Exact THEN 0 ELSE 1 END, pkid DESC
            """, new { Pattern = SqlHelper.ToLikePattern(promoCode), Exact = promoCode?.Trim() });
    }
}
