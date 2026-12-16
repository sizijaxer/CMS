using CMS.API.Data;
using CMS.API.Models;
using CMS.API.Repositories;
using CMS.API.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.SqlClient;

namespace CMS.API.Controllers;

/// <summary>The menu editor: the whole menu tree, and its groups.</summary>
[ApiController]
[Authorize(Roles = RoleNames.Admin)]
[ProducesResponseType(StatusCodes.Status403Forbidden)]
[Route("api/menu-groups")]
public class MenuGroupsController(IMenuGroupRepository repository) : ControllerBase
{
    /// <summary>The full tree, empty groups included.</summary>
    [HttpGet]
    public Task<IReadOnlyList<MenuGroupNode>> GetAll() => repository.GetAllAsync();

    [HttpGet("{pkid:int}")]
    public async Task<ActionResult<MenuGroupNode>> Get(int pkid) =>
        await repository.GetAsync(pkid) is { } group ? group : GroupNotFound(pkid);

    /// <summary>Adds an empty group after the others.</summary>
    [HttpPost]
    [ProducesResponseType<MenuGroupNode>(StatusCodes.Status201Created)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status400BadRequest)]
    public async Task<ActionResult<MenuGroupNode>> Create(MenuGroupRequest request)
    {
        var pkid = await repository.CreateAsync(request);
        return CreatedAtAction(nameof(Get), new { pkid }, await repository.GetAsync(pkid));
    }

    [HttpPut]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public async Task<ActionResult> Update(MenuGroupRequest request) =>
        await repository.UpdateAsync(request) ? NoContent() : GroupNotFound(request.Pkid);

    /// <summary>Moves the group one place up or down. At the edge, nothing changes.</summary>
    [HttpPut("{pkid:int}/move")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public async Task<ActionResult> Move(int pkid, MenuGroupMoveRequest request) =>
        await repository.MoveAsync(pkid, request.Direction == MenuGroupMoveRequest.Up)
            ? NoContent()
            : GroupNotFound(pkid);

    [HttpDelete("{pkid:int}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    public async Task<ActionResult> Delete(int pkid)
    {
        try
        {
            return await repository.DeleteAsync(pkid) ? NoContent() : GroupNotFound(pkid);
        }
        catch (SqlException ex) when (ex.IsForeignKeyViolation())
        {
            return Problem(detail: "此群組仍有選單項目，無法刪除", statusCode: StatusCodes.Status409Conflict);
        }
    }

    private ObjectResult GroupNotFound(int pkid) =>
        Problem(detail: $"找不到選單群組「{pkid}」", statusCode: StatusCodes.Status404NotFound);
}
