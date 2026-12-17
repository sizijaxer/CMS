using CMS.API.Data;
using CMS.API.Models;
using CMS.API.Repositories;
using CMS.API.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.SqlClient;

namespace CMS.API.Controllers;

/// <summary>Admin role only, as for roles.</summary>
[ApiController]
[Authorize(Roles = RoleNames.Admin)]
[ProducesResponseType(StatusCodes.Status403Forbidden)]
[Route("api/app-users")]
public class AppUsersController(IAppUserRepository repository) : ControllerBase
{
    [HttpGet]
    public Task<IEnumerable<AppUser>> GetAll() => repository.QueryAsync(new AppUserQuery());

    [HttpPost("query")]
    public Task<IEnumerable<AppUser>> Query(AppUserQuery query) => repository.QueryAsync(query);

    [HttpGet("{id}")]
    public async Task<ActionResult<AppUser>> Get(string id) =>
        await repository.GetAsync(id) is { } user ? user : UserNotFound(id);

    [HttpPost]
    [ProducesResponseType<AppUser>(StatusCodes.Status201Created)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status500InternalServerError)]
    public async Task<ActionResult<AppUser>> Create(AppUserRequest request)
    {
        Normalize(request);
        try
        {
            await repository.CreateAsync(request);
        }
        catch (DefaultPasswordNotConfiguredException)
        {
            return Problem(detail: "系統設定 appConfig 缺少預設密碼，無法建立使用者",
                statusCode: StatusCodes.Status500InternalServerError);
        }
        catch (SqlException ex) when (ex.IsDuplicateKey())
        {
            return Problem(detail: $"使用者帳號「{request.UserId}」已存在", statusCode: StatusCodes.Status409Conflict);
        }
        catch (SqlException ex) when (ex.IsForeignKeyViolation())
        {
            return UnknownRole();
        }

        return CreatedAtAction(nameof(Get), new { id = request.UserId }, await repository.GetAsync(request.UserId));
    }

    [HttpPut]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public async Task<ActionResult> Update(AppUserRequest request)
    {
        Normalize(request);
        try
        {
            return await repository.UpdateAsync(request) ? NoContent() : UserNotFound(request.UserId);
        }
        catch (SqlException ex) when (ex.IsForeignKeyViolation())
        {
            return UnknownRole();
        }
    }

    [HttpDelete("{id}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    public async Task<ActionResult> Delete(string id)
    {
        try
        {
            return await repository.DeleteAsync(id) ? NoContent() : UserNotFound(id);
        }
        catch (SqlException ex) when (ex.IsForeignKeyViolation())
        {
            return Problem(detail: $"使用者「{id}」仍有角色或 token 用量紀錄，無法刪除", statusCode: StatusCodes.Status409Conflict);
        }
    }

    /// <summary>
    /// Sets the password back to SysConfig appConfig.defaultPassword (read now) and PasswordUpdatedTime to now.
    /// 204 with no body: no password or hash is ever returned.
    /// </summary>
    [HttpPost("{id}/reset-password")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status500InternalServerError)]
    public async Task<ActionResult> ResetPassword(string id)
    {
        try
        {
            return await repository.ResetPasswordAsync(id) ? NoContent() : UserNotFound(id);
        }
        catch (DefaultPasswordNotConfiguredException)
        {
            return Problem(detail: "系統設定 appConfig 缺少預設密碼，無法重設密碼",
                statusCode: StatusCodes.Status500InternalServerError);
        }
    }

    private static void Normalize(AppUserRequest request)
    {
        request.UserId = request.UserId.Trim();
        request.UserName = request.UserName.Trim();
    }

    private ObjectResult UserNotFound(string id) =>
        Problem(detail: $"找不到使用者「{id}」", statusCode: StatusCodes.Status404NotFound);

    private ObjectResult UnknownRole() =>
        Problem(detail: "所選的角色不存在", statusCode: StatusCodes.Status400BadRequest);
}
