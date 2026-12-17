using System.Security.Claims;
using CMS.API.Models;
using CMS.API.Repositories;
using Microsoft.AspNetCore.Mvc;
using Microsoft.IdentityModel.JsonWebTokens;

namespace CMS.API.Controllers;

/// <summary>
/// The signed-in user's personal report key, for the Claude Code token usage hook. The user is the JWT's `sub`;
/// nothing here can name another user. The key is returned once, by POST; reads never return it or its hash.
/// </summary>
[ApiController]
[Route("api/auth/report-key")]
public class ReportKeyController(IReportKeyRepository repository) : ControllerBase
{
    [HttpGet]
    [ProducesResponseType<ReportKeyStatus>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<ReportKeyStatus>> Get() =>
        CurrentUserId() is { } userId && await repository.GetStatusAsync(userId) is { } status
            ? status
            : UserGone();

    /// <summary>Creates a key, replacing any existing one at once.</summary>
    [HttpPost]
    [ProducesResponseType<CreatedReportKey>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<CreatedReportKey>> Create() =>
        CurrentUserId() is { } userId && await repository.CreateAsync(userId) is { } created
            ? created
            : UserGone();

    /// <summary>Revokes the key. Without a key there is nothing to do, which is not an error.</summary>
    [HttpDelete]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public async Task<ActionResult> Revoke() =>
        CurrentUserId() is { } userId && await repository.RevokeAsync(userId)
            ? NoContent()
            : UserGone();

    private string? CurrentUserId() =>
        User.FindFirstValue(JwtRegisteredClaimNames.Sub) is { Length: > 0 } userId ? userId : null;

    // As on the profile endpoints: a deleted or inactive user is 404, never 401, which the app treats as signed out.
    private ActionResult UserGone() =>
        Problem(detail: "找不到使用者，或帳號已停用", statusCode: StatusCodes.Status404NotFound);
}
