using CMS.API.Models;
using CMS.API.Repositories;
using CMS.API.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CMS.API.Controllers;

/// <summary>
/// Claude Code token usage, Admin role only. <see cref="TokenUsageReportsController"/> takes the reports, on the same route.
/// </summary>
[ApiController]
[Authorize(Roles = RoleNames.Admin)]
[ProducesResponseType(StatusCodes.Status403Forbidden)]
[Route("api/token-usages")]
public class TokenUsagesController(ITokenUsageRepository repository) : ControllerBase
{
    /// <summary>Daily usage per user, project and model, oldest date first.</summary>
    [HttpGet]
    [ProducesResponseType<IEnumerable<DailyTokenUsage>>(StatusCodes.Status200OK)]
    [ProducesResponseType<ValidationProblemDetails>(StatusCodes.Status400BadRequest)]
    public Task<IEnumerable<DailyTokenUsage>> Get([FromQuery] TokenUsageQuery query) =>
        repository.QueryDailyAsync(query);
}
