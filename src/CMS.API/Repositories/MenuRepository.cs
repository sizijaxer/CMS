using CMS.API.Data;
using CMS.API.Models;
using CMS.API.Services;
using Dapper;

namespace CMS.API.Repositories;

public interface IMenuRepository
{
    /// <summary>The menu of an active user, or null if the user does not exist or is inactive.</summary>
    Task<Menu?> GetForUserAsync(string userId);
}

/// <summary>Reads the menu by the user's roles in the database, so a role change does not wait for a new token.</summary>
public class MenuRepository(IDbConnectionFactory db, IMenuGroupRepository tree) : IMenuRepository
{
    public async Task<Menu?> GetForUserAsync(string userId)
    {
        await using var connection = await db.OpenAsync();
        // COLLATE: the column ignores case, but the token's UserId names exactly one user.
        if (await connection.QuerySingleOrDefaultAsync<int?>("""
            SELECT pkid FROM AppUser
            WHERE UserId = @userId COLLATE Latin1_General_100_BIN2 AND IsActive = 1
            """, new { userId }) is null)
            return null;

        // One table at a time: a query that joins them can deadlock with a change to the menu or its assignments.
        var roles = (await connection.QueryAsync<string>(
            "SELECT RoleId FROM AppUserRole WHERE UserId = @userId", new { userId })).AsList();
        var isAdmin = roles.Contains(RoleNames.Admin);
        var assigned = (await connection.QueryAsync<int>(
            "SELECT MenuItemPkid FROM AppRoleMenuItem WHERE RoleId IN @roles", new { roles })).ToHashSet();

        var groups = (await tree.GetAllAsync())
            .Select(g => new MenuGroup(g.Pkid, g.LabelZh, g.LabelEn, g.Items
                .Where(i => isAdmin || (assigned.Contains(i.Pkid) && !MenuPages.IsAdminOnly(i.Route)))
                .Select(i => new MenuItem(i.Pkid, i.LabelZh, i.LabelEn, i.Route, i.Icon))
                .ToList()))
            .Where(g => g.Items.Count > 0)
            .ToList();
        return new Menu(isAdmin, groups);
    }
}
