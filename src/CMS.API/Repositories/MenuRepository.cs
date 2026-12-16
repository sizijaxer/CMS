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
public class MenuRepository(IDbConnectionFactory db) : IMenuRepository
{
    private const string AdminRole = "Admin";

    private sealed record Row(
        int GroupPkid, string GroupLabelZh, string GroupLabelEn,
        int Pkid, string LabelZh, string LabelEn, string Route, string Icon);

    public async Task<Menu?> GetForUserAsync(string userId)
    {
        await using var connection = await db.OpenAsync();
        // COLLATE: the column ignores case, but the token's UserId names exactly one user.
        if (await connection.QuerySingleOrDefaultAsync<int?>("""
            SELECT pkid FROM AppUser
            WHERE UserId = @userId COLLATE Latin1_General_100_BIN2 AND IsActive = 1
            """, new { userId }) is null)
            return null;

        var isAdmin = (await connection.QueryAsync<string>(
            "SELECT RoleId FROM AppUserRole WHERE UserId = @userId", new { userId })).Contains(AdminRole);
        var rows = await connection.QueryAsync<Row>("""
            SELECT g.pkid AS GroupPkid, g.LabelZh AS GroupLabelZh, g.LabelEn AS GroupLabelEn,
                   i.pkid, i.LabelZh, i.LabelEn, i.Route, i.Icon
            FROM MenuItem i
            JOIN MenuGroup g ON g.pkid = i.MenuGroupPkid
            WHERE @isAdmin = 1 OR (i.Route IN @assignable AND EXISTS (
                SELECT 1
                FROM AppRoleMenuItem a
                JOIN AppUserRole ur ON ur.RoleId = a.RoleId
                WHERE a.MenuItemPkid = i.pkid AND ur.UserId = @userId))
            ORDER BY g.DisplayOrder, g.pkid, i.DisplayOrder, i.pkid
            """,
            new { isAdmin, userId, assignable = MenuPages.All.Where(p => !p.AdminOnly).Select(p => p.Route) });

        // GroupBy keeps the query's order; a group without visible items has no row, so it is left out.
        var groups = rows
            .GroupBy(r => (r.GroupPkid, r.GroupLabelZh, r.GroupLabelEn))
            .Select(g => new MenuGroup(g.Key.GroupPkid, g.Key.GroupLabelZh, g.Key.GroupLabelEn,
                g.Select(r => new MenuItem(r.Pkid, r.LabelZh, r.LabelEn, r.Route, r.Icon)).ToList()))
            .ToList();
        return new Menu(isAdmin, groups);
    }
}
