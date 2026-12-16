using CMS.API.Models;
using CMS.API.Repositories;
using CMS.API.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CMS.API.Controllers;

/// <summary>Which role sees which menu item. Admin role only, so nobody can widen their own access.</summary>
[ApiController]
[Authorize(Roles = RoleNames.Admin)]
[ProducesResponseType(StatusCodes.Status403Forbidden)]
[Route("api/menu-authorizations")]
public class MenuAuthorizationsController(IMenuAuthorizationRepository repository) : ControllerBase
{
    /// <summary>Every role, every item by group in menu order, and the current assignments.</summary>
    [HttpGet]
    public Task<MenuAuthorization> Get() => repository.GetAsync();

    /// <summary>
    /// Adds and removes the listed assignments, all or none. Adding one that exists, or removing one that does not,
    /// is not an error.
    /// </summary>
    [HttpPut]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status400BadRequest)]
    public async Task<ActionResult> Save(MenuAuthorizationRequest request) =>
        await repository.SaveAsync(request) is { } refusal
            ? Problem(detail: refusal, statusCode: StatusCodes.Status400BadRequest)
            : NoContent();
}
