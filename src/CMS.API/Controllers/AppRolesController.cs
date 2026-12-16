using CMS.API.Data;
using CMS.API.Models;
using CMS.API.Repositories;
using CMS.API.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.SqlClient;

namespace CMS.API.Controllers;

/// <summary>Admin role only: whoever edits roles decides who is an Admin.</summary>
[ApiController]
[Authorize(Roles = RoleNames.Admin)]
[ProducesResponseType(StatusCodes.Status403Forbidden)]
[Route("api/app-roles")]
public class AppRolesController(IAppRoleRepository repository) : ControllerBase
{
    [HttpGet]
    public Task<IEnumerable<AppRole>> GetAll() => repository.QueryAsync(new AppRoleQuery());

    [HttpPost("query")]
    public Task<IEnumerable<AppRole>> Query(AppRoleQuery query) => repository.QueryAsync(query);

    [HttpGet("{id}")]
    public async Task<ActionResult<AppRole>> Get(string id) =>
        await repository.GetAsync(id) is { } role ? role : RoleNotFound(id);

    [HttpPost]
    [ProducesResponseType<AppRole>(StatusCodes.Status201Created)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    public async Task<ActionResult<AppRole>> Create(AppRoleRequest request)
    {
        Normalize(request);
        try
        {
            await repository.CreateAsync(request);
        }
        catch (SqlException ex) when (ex.IsDuplicateKey())
        {
            return Problem(detail: $"角色代碼「{request.RoleId}」已存在", statusCode: StatusCodes.Status409Conflict);
        }
        catch (SqlException ex) when (ex.IsForeignKeyViolation())
        {
            return UnknownUser();
        }

        return CreatedAtAction(nameof(Get), new { id = request.RoleId }, await repository.GetAsync(request.RoleId));
    }

    [HttpPut]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public async Task<ActionResult> Update(AppRoleRequest request)
    {
        Normalize(request);
        try
        {
            return await repository.UpdateAsync(request) ? NoContent() : RoleNotFound(request.RoleId);
        }
        catch (SqlException ex) when (ex.IsForeignKeyViolation())
        {
            return UnknownUser();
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
            return await repository.DeleteAsync(id) ? NoContent() : RoleNotFound(id);
        }
        catch (SqlException ex) when (ex.IsForeignKeyViolation())
        {
            return Problem(detail: $"角色「{id}」仍有使用者，無法刪除", statusCode: StatusCodes.Status409Conflict);
        }
    }

    private static void Normalize(AppRoleRequest request)
    {
        request.RoleId = request.RoleId.Trim();
        request.RoleName = request.RoleName.Trim();
        request.Description = string.IsNullOrWhiteSpace(request.Description) ? null : request.Description.Trim();
    }

    private ObjectResult RoleNotFound(string id) =>
        Problem(detail: $"找不到角色「{id}」", statusCode: StatusCodes.Status404NotFound);

    private ObjectResult UnknownUser() =>
        Problem(detail: "所選的使用者不存在", statusCode: StatusCodes.Status400BadRequest);
}
