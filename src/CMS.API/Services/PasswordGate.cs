using System.Globalization;
using CMS.API.Repositories;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.IdentityModel.JsonWebTokens;

namespace CMS.API.Services;

/// <summary>An endpoint a user may call while they still have to change the default password.</summary>
[AttributeUsage(AttributeTargets.Method)]
public sealed class AllowBeforePasswordChangeAttribute : Attribute;

/// <summary>
/// Checks every bearer token against the user's password as it is now, before authorization:
/// a token issued before the last password change or reset (or for a deleted user) is a 401, as it is no longer valid;
/// a user who still has the system default password gets a 403 with <see cref="Code"/> from every endpoint but those
/// marked <see cref="AllowBeforePasswordChangeAttribute"/>. Anonymous endpoints are not checked.
/// </summary>
public class PasswordGate(RequestDelegate next)
{
    public const string Code = "password_change_required";
    public const string Message = "您使用的是系統預設密碼，請先變更密碼";

    /// <summary>Token claim: which password the token was issued for, as <see cref="Stamp"/> of its PasswordUpdatedTime.</summary>
    public const string StampClaim = "pwd_time";

    /// <summary>"0" for a password that was never changed here (the column is NULL).</summary>
    public static string Stamp(DateTime? passwordUpdatedTime) =>
        (passwordUpdatedTime?.Ticks ?? 0).ToString(CultureInfo.InvariantCulture);

    public async Task InvokeAsync(HttpContext context, IAuthRepository repository)
    {
        var endpoint = context.GetEndpoint();
        if (endpoint is null || endpoint.Metadata.GetMetadata<IAllowAnonymous>() is not null ||
            context.User.Identity?.IsAuthenticated != true)
        {
            await next(context);
            return;
        }

        var userId = context.User.FindFirst(JwtRegisteredClaimNames.Sub)?.Value ?? "";
        var password = await repository.GetPasswordStateAsync(userId);
        if (password is null || context.User.FindFirst(StampClaim)?.Value != Stamp(password.UpdatedTime))
        {
            await context.ChallengeAsync();
            return;
        }

        if (password.IsDefault && endpoint.Metadata.GetMetadata<AllowBeforePasswordChangeAttribute>() is null)
        {
            context.Response.StatusCode = StatusCodes.Status403Forbidden;
            await context.Response.WriteAsJsonAsync(
                new ProblemDetails
                {
                    Type = "https://tools.ietf.org/html/rfc9110#section-15.5.4",
                    Title = "Forbidden",
                    Status = StatusCodes.Status403Forbidden,
                    Detail = Message,
                    Extensions = { ["code"] = Code },
                },
                options: null, contentType: "application/problem+json", context.RequestAborted);
            return;
        }

        await next(context);
    }
}
