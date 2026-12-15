using CMS.API.Models;
using CMS.API.Repositories;
using Microsoft.AspNetCore.Mvc;

namespace CMS.API.Controllers;

[ApiController]
[Route("api/lookups")]
public class LookupsController(ILookupRepository repository) : ControllerBase
{
    [HttpGet("app-roles")]
    public Task<IEnumerable<AppRoleLookup>> GetAppRoles() => repository.GetAppRolesAsync();

    [HttpGet("app-users")]
    public Task<IEnumerable<AppUserLookup>> GetAppUsers() => repository.GetAppUsersAsync();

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
}
