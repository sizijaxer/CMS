using System.Security.Claims;
using CMS.API.Models;
using CMS.API.Repositories;
using Microsoft.AspNetCore.Mvc;
using Microsoft.IdentityModel.JsonWebTokens;

namespace CMS.API.Controllers;

[ApiController]
[Route("api/menu")]
public class MenuController(IMenuRepository repository) : ControllerBase
{
    /// <summary>The signed-in user's sidebar: the items assigned to any of their roles, or every item for Admin.</summary>
    [HttpGet]
    [ProducesResponseType<Menu>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<Menu>> Get()
    {
        if (User.FindFirstValue(JwtRegisteredClaimNames.Sub) is not { Length: > 0 } userId)
            return Unauthorized();

        return await repository.GetForUserAsync(userId) is { } menu
            ? menu
            : Problem(detail: "找不到使用者，或帳號已停用", statusCode: StatusCodes.Status404NotFound);
    }
}
