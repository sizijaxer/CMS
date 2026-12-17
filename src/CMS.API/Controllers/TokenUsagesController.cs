using CMS.API.Models;
using CMS.API.Repositories;
using CMS.API.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CMS.API.Controllers;

/// <summary>
/// Claude Code token usage. The Admin role is on the action, not the class: the report endpoint on this route (#14) takes
/// a report key instead, and a class-level role would apply to it too.
/// </summary>
[ApiController]
[Route("api/token-usages")]
public class TokenUsagesController(ITokenUsageRepository repository) : ControllerBase
{
    /// <summary>Daily usage per user, project and model, oldest date first.</summary>
    [HttpGet]
    [Authorize(Roles = RoleNames.Admin)]
    [ProducesResponseType<IEnumerable<DailyTokenUsage>>(StatusCodes.Status200OK)]
    [ProducesResponseType<ValidationProblemDetails>(StatusCodes.Status400BadRequest)]
    public Task<IEnumerable<DailyTokenUsage>> Get([FromQuery] TokenUsageQuery query) =>
        repository.QueryDailyAsync(query);
}
