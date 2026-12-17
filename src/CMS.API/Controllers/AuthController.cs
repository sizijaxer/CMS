using CMS.API.Models;
using CMS.API.Repositories;
using CMS.API.Services;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.IdentityModel.JsonWebTokens;

namespace CMS.API.Controllers;

[ApiController]
[Route("api/auth")]
public class AuthController(
    IAuthRepository repository, IAccessTokenService tokens, IDefaultPasswordProvider defaultPassword) : ControllerBase
{
    /// <summary>
    /// Checks the credentials and returns the user profile with a 24-hour access token. With the system default
    /// password, mustChangePassword is true and the token only works for change-password (<see cref="PasswordGate"/>).
    /// </summary>
    [AllowAnonymous]
    [HttpPost("login")]
    [ProducesResponseType<UserProfile>(StatusCodes.Status200OK)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status500InternalServerError)]
    public async Task<ActionResult<UserProfile>> Login(LoginRequest request)
    {
        // One answer for an unknown user, an inactive user and a wrong password.
        if (await repository.AuthenticateAsync(request.UserId, request.Password) is not { } user)
            return Problem(detail: "帳號或密碼錯誤 (invalid credentials)", statusCode: StatusCodes.Status401Unauthorized);

        return await SignInAsync(user, await defaultPassword.IsDefaultPasswordAsync(request.Password));
    }

    /// <summary>The caller, from the bearer token's claims. 401 without a valid token (global policy).</summary>
    [HttpGet("me")]
    [ProducesResponseType<CurrentUser>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    public CurrentUser Me() => new(
        User.FindFirstValue(JwtRegisteredClaimNames.Sub) ?? "",
        User.FindFirstValue(JwtRegisteredClaimNames.Name) ?? "",
        User.FindAll("role").Select(c => c.Value).ToList());

    /// <summary>
    /// Changes the signed-in user's UserName. The user is the token's `sub`; nothing in the body can name another
    /// user or change roles. The token keeps the old name until the next login.
    /// </summary>
    [HttpPut("profile")]
    [ProducesResponseType<ProfileResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<ProfileResponse>> UpdateProfile(ProfileRequest request)
    {
        if (User.FindFirstValue(JwtRegisteredClaimNames.Sub) is not { Length: > 0 } userId)
            return Unauthorized();

        return await repository.UpdateUserNameAsync(userId, request.UserName)
            ? new ProfileResponse(userId, request.UserName)
            : UserGone();
    }

    /// <summary>
    /// Changes the signed-in user's password (the token's `sub`). Checks, in order: the current password, the
    /// complexity of the new one (<see cref="PasswordPolicy"/>), that it is not the system default password, and that
    /// the confirmation matches. Each failure is a 400 validation problem keyed by its field, and changes nothing. Not
    /// 401: the app treats 401 as signed out. The change ends every token issued before it, so it returns a new one.
    /// </summary>
    [AllowBeforePasswordChange]
    [HttpPost("change-password")]
    [ProducesResponseType<UserProfile>(StatusCodes.Status200OK)]
    [ProducesResponseType<ValidationProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<UserProfile>> ChangePassword(ChangePasswordRequest request)
    {
        if (User.FindFirstValue(JwtRegisteredClaimNames.Sub) is not { Length: > 0 } userId)
            return Unauthorized();

        if (await repository.GetPasswordHashAsync(userId) is not { } storedHash)
            return UserGone();

        var currentHash = Encoding.UTF8.GetBytes(DefaultPasswordProvider.Hash(request.CurrentPassword));
        if (!CryptographicOperations.FixedTimeEquals(currentHash, Encoding.UTF8.GetBytes(storedHash.ToLowerInvariant())))
            return FieldError(nameof(request.CurrentPassword), "目前密碼不正確");

        if (!PasswordPolicy.IsComplex(request.NewPassword))
            return FieldError(nameof(request.NewPassword), PasswordPolicy.Message);

        if (await defaultPassword.IsDefaultPasswordAsync(request.NewPassword))
            return FieldError(nameof(request.NewPassword), "新密碼不可與系統預設密碼相同");

        if (request.NewPassword != request.ConfirmPassword)
            return FieldError(nameof(request.ConfirmPassword), "新密碼與確認新密碼不一致");

        if (!await repository.SetPasswordHashAsync(userId, storedHash, DefaultPasswordProvider.Hash(request.NewPassword)) ||
            await repository.GetUserAsync(userId) is not { } user)
            return UserGone(); // deactivated, deleted or changed elsewhere since the check

        return await SignInAsync(user, mustChangePassword: false);
    }

    private async Task<ActionResult<UserProfile>> SignInAsync(AuthenticatedUser user, bool mustChangePassword)
    {
        try
        {
            return new UserProfile(user.UserId, user.UserName, await tokens.CreateTokenAsync(user), mustChangePassword);
        }
        catch (SigningKeyNotConfiguredException)
        {
            return Problem(detail: "系統設定 appConfig 缺少有效的 symmetricSecurityKey，無法登入",
                statusCode: StatusCodes.Status500InternalServerError);
        }
    }

    private ActionResult UserGone() =>
        Problem(detail: "找不到使用者，或帳號已停用", statusCode: StatusCodes.Status404NotFound);

    private ActionResult FieldError(string field, string message)
    {
        // Same key style as [ApiController]'s own validation errors: the property name.
        ModelState.AddModelError(field, message);
        return ValidationProblem(ModelState);
    }
}
