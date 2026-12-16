using CMS.API.Models;

namespace CMS.API.Repositories;

public enum MenuItemResult
{
    Saved,
    NotFound,
    GroupNotFound,
    /// <summary>Another item has the page.</summary>
    PageInUse,
    /// <summary>One of the menu pages' own items would be deleted or lose its page.</summary>
    Protected,
    /// <summary>The item is assigned to roles, which cannot open an Admin-only page.</summary>
    AssignedToRoles,
}

public interface IMenuItemRepository
{
    Task<MenuItemDetail?> GetAsync(int pkid);

    /// <summary>Adds the item after the others in its group; the pkid is 0 unless it was saved.</summary>
    Task<(MenuItemResult Result, int Pkid)> CreateAsync(MenuItemRequest request);

    /// <summary>An item given another group goes last there; otherwise it keeps its place.</summary>
    Task<MenuItemResult> UpdateAsync(MenuItemRequest request);

    /// <summary>
    /// Moves the item one place up or down in its group; at the edge nothing changes. False if there is no such item.
    /// </summary>
    Task<bool> MoveAsync(int pkid, bool up);

    /// <summary>Deletes the item and its role assignments.</summary>
    Task<MenuItemResult> DeleteAsync(int pkid);
}
