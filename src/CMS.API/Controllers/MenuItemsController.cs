using CMS.API.Models;
using CMS.API.Repositories;
using CMS.API.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CMS.API.Controllers;

/// <summary>The items of the menu editor. The tree they are shown in comes from <see cref="MenuGroupsController"/>.</summary>
[ApiController]
[Authorize(Roles = RoleNames.Admin)]
[ProducesResponseType(StatusCodes.Status403Forbidden)]
[Route("api/menu-items")]
public class MenuItemsController(IMenuItemRepository repository) : ControllerBase
{
    [HttpGet("{pkid:int}")]
    [ProducesResponseType<MenuItemDetail>(StatusCodes.Status200OK)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<MenuItemDetail>> Get(int pkid) =>
        await repository.GetAsync(pkid) is { } item ? item : Refused(MenuItemResult.NotFound, pkid);

    /// <summary>Adds an item after the others in its group, assigned to no role.</summary>
    [HttpPost]
    [ProducesResponseType<MenuItemDetail>(StatusCodes.Status201Created)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    public async Task<ActionResult<MenuItemDetail>> Create(MenuItemRequest request)
    {
        var (result, pkid) = await repository.CreateAsync(request);
        return result == MenuItemResult.Saved
            ? CreatedAtAction(nameof(Get), new { pkid }, await repository.GetAsync(pkid))
            : Refused(result, pkid);
    }

    /// <summary>Changes the item. Given another group, it goes last there.</summary>
    [HttpPut]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    public async Task<ActionResult> Update(MenuItemRequest request)
    {
        var result = await repository.UpdateAsync(request);
        return result == MenuItemResult.Saved ? NoContent() : Refused(result, request.Pkid ?? 0);
    }

    /// <summary>Moves the item one place up or down in its group. At the edge, nothing changes.</summary>
    [HttpPut("{pkid:int}/move")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public async Task<ActionResult> Move(int pkid, MenuMoveRequest request) =>
        await repository.MoveAsync(pkid, request.Direction == MenuMoveRequest.Up)
            ? NoContent()
            : Refused(MenuItemResult.NotFound, pkid);

    /// <summary>Deletes the item and its role assignments.</summary>
    [HttpDelete("{pkid:int}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    public async Task<ActionResult> Delete(int pkid)
    {
        var result = await repository.DeleteAsync(pkid);
        return result == MenuItemResult.Saved ? NoContent() : Refused(result, pkid);
    }

    private ObjectResult Refused(MenuItemResult result, int pkid)
    {
        var (status, detail) = result switch
        {
            MenuItemResult.NotFound => (StatusCodes.Status404NotFound, $"找不到選單項目「{pkid}」"),
            MenuItemResult.GroupNotFound => (StatusCodes.Status400BadRequest, "選單群組不存在，可能已被刪除"),
            MenuItemResult.PageInUse => (StatusCodes.Status409Conflict, "此頁面已在選單中"),
            MenuItemResult.Protected =>
                (StatusCodes.Status409Conflict, "選單維護與選單權限的項目不可刪除或改為其他頁面"),
            MenuItemResult.AssignedToRoles =>
                (StatusCodes.Status409Conflict, "此項目已指派給角色，不可改為僅限 Admin 的頁面"),
            _ => throw new ArgumentOutOfRangeException(nameof(result), result, null),
        };
        return Problem(detail: detail, statusCode: status);
    }
}
