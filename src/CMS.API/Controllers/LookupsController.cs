using CMS.API.Models;
using CMS.API.Repositories;
using CMS.API.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CMS.API.Controllers;

[ApiController]
[Route("api/lookups")]
public class LookupsController(ILookupRepository repository) : ControllerBase
{
    [Authorize(Roles = RoleNames.Admin)]
    [HttpGet("app-roles")]
    [ProducesResponseType<IEnumerable<AppRoleLookup>>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    public Task<IEnumerable<AppRoleLookup>> GetAppRoles() => repository.GetAppRolesAsync();

    [Authorize(Roles = RoleNames.Admin)]
    [HttpGet("app-users")]
    [ProducesResponseType<IEnumerable<AppUserLookup>>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    public Task<IEnumerable<AppUserLookup>> GetAppUsers() => repository.GetAppUsersAsync();

    /// <summary>Every page a menu item can open, for the menu editor.</summary>
    [Authorize(Roles = RoleNames.Admin)]
    [HttpGet("menu-pages")]
    [ProducesResponseType<IReadOnlyList<MenuPage>>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    public IReadOnlyList<MenuPage> GetMenuPages() => MenuPages.All;

    [HttpGet("publish-statuses")]
    public Task<IEnumerable<PublishStatusLookup>> GetPublishStatuses() => repository.GetPublishStatusesAsync();

    [HttpGet("partners")]
    public Task<IEnumerable<PartnerLookup>> GetPartners() => repository.GetPartnersAsync();

    [HttpGet("course-groups")]
    public Task<IEnumerable<CourseGroupLookup>> GetCourseGroups() => repository.GetCourseGroupsAsync();

    [HttpGet("certifications")]
    public Task<IEnumerable<CertificationLookup>> GetCertifications() => repository.GetCertificationsAsync();

    [HttpGet("job-categories")]
    public Task<IEnumerable<JobCategoryLookup>> GetJobCategories() => repository.GetJobCategoriesAsync();

    [HttpGet("training-centers")]
    public Task<IEnumerable<TrainingCenterLookup>> GetTrainingCenters() => repository.GetTrainingCentersAsync();

    /// <summary>At most 20 promotions whose PromoCode contains the keyword, an exact match first.</summary>
    [HttpGet("promotions")]
    public Task<IEnumerable<PromotionLookup>> GetPromotions(string? promoCode) => repository.GetPromotionsAsync(promoCode);
}
