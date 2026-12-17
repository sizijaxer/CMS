using System.Security.Claims;
using System.Text.Encodings.Web;
using CMS.API.Repositories;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Options;

namespace CMS.API.Services;

/// <summary>
/// `Authorization: ReportKey &lt;key&gt;`: a user's personal key for reporting token usage from a Claude Code hook,
/// which cannot sign in. Only endpoints marked
/// <c>[Authorize(AuthenticationSchemes = ReportKeyAuthentication.Scheme)]</c> accept it; every other endpoint still
/// needs a JWT. Unknown or revoked key: 401. Key of an inactive user: 403.
/// </summary>
public static class ReportKeyAuthentication
{
    public const string Scheme = "ReportKey";
}

public class ReportKeyAuthenticationHandler(
    IOptionsMonitor<AuthenticationSchemeOptions> options,
    ILoggerFactory logger,
    UrlEncoder encoder,
    IReportKeyRepository keys)
    : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
{
    private bool _ownerInactive;

    protected override async Task<AuthenticateResult> HandleAuthenticateAsync()
    {
        var header = Request.Headers.Authorization.ToString();
        var prefix = ReportKeyAuthentication.Scheme + " ";
        if (!header.StartsWith(prefix, StringComparison.OrdinalIgnoreCase))
            return AuthenticateResult.NoResult();

        var key = header[prefix.Length..].Trim();
        if (key.Length == 0 || await keys.FindOwnerAsync(key) is not { } owner)
            return AuthenticateResult.Fail("Unknown or revoked report key.");

        if (!owner.IsActive)
        {
            _ownerInactive = true;
            return AuthenticateResult.Fail("The report key's user is inactive.");
        }

        var principal = new ClaimsPrincipal(new ClaimsIdentity(
            [new Claim("sub", owner.UserId), new Claim("name", owner.UserName)],
            ReportKeyAuthentication.Scheme, "name", "role"));

        // RowAudit names the key's owner for the LastUsedTime change.
        Context.User = principal;
        await keys.RecordUseAsync(owner.UserId);

        return AuthenticateResult.Success(new AuthenticationTicket(principal, ReportKeyAuthentication.Scheme));
    }

    protected override Task HandleChallengeAsync(AuthenticationProperties properties)
    {
        if (_ownerInactive)
            return WriteProblemAsync(StatusCodes.Status403Forbidden, "回報金鑰的使用者帳號已停用");

        Response.Headers.WWWAuthenticate = ReportKeyAuthentication.Scheme;
        return WriteProblemAsync(StatusCodes.Status401Unauthorized, "回報金鑰無效或已撤銷");
    }

    private Task WriteProblemAsync(int status, string detail)
    {
        Response.StatusCode = status;
        return Context.RequestServices.GetRequiredService<IProblemDetailsService>().WriteAsync(new ProblemDetailsContext
        {
            HttpContext = Context,
            ProblemDetails = new ProblemDetails { Status = status, Detail = detail },
        }).AsTask();
    }
}
