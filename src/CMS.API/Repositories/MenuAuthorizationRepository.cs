using CMS.API.Data;
using CMS.API.Models;
using CMS.API.Services;
using Dapper;

namespace CMS.API.Repositories;

public interface IMenuAuthorizationRepository
{
    Task<MenuAuthorization> GetAsync();

    /// <summary>Applies every change, or none: null when saved, else why the request was refused.</summary>
    Task<string?> SaveAsync(MenuAuthorizationRequest request);
}

public class MenuAuthorizationRepository(IDbConnectionFactory db, IMenuGroupRepository tree, IRowAuditWriter audit)
    : IMenuAuthorizationRepository
{
    public async Task<MenuAuthorization> GetAsync()
    {
        await using var connection = await db.OpenAsync();
        // One table at a time: a query that joins them can deadlock with a change to the menu or its assignments.
        var roles = (await connection.QueryAsync<(string RoleId, string RoleName)>(
            "SELECT RoleId, RoleName FROM AppRole ORDER BY RoleId")).AsList();
        var assignments = await connection.QueryAsync<(string RoleId, int MenuItemPkid)>(
            "SELECT RoleId, MenuItemPkid FROM AppRoleMenuItem ORDER BY RoleId, MenuItemPkid");
        var groups = await tree.GetAllAsync();

        // The RoleId as AppRole spells it: the foreign key ignores case, but the page matches the two as text.
        var spelling = roles.ToDictionary(r => r.RoleId, r => r.RoleId, StringComparer.OrdinalIgnoreCase);
        return new MenuAuthorization(
            roles.Select(r => new MenuAuthorizationRole(r.RoleId, r.RoleName, r.RoleId == RoleNames.Admin)).ToList(),
            groups
                .Where(g => g.Items.Count > 0)
                .Select(g => new MenuAuthorizationGroup(g.Pkid, g.LabelZh, g.LabelEn, g.Items
                    .Select(i => new MenuAuthorizationItem(
                        i.Pkid, i.LabelZh, i.LabelEn, i.Route, MenuPages.IsAdminOnly(i.Route)))
                    .ToList()))
                .ToList(),
            assignments
                .Where(a => spelling.ContainsKey(a.RoleId)) // else the role was deleted since it was read
                .Select(a => new MenuAuthorizationAssignment { RoleId = spelling[a.RoleId], MenuItemPkid = a.MenuItemPkid })
                .ToList());
    }

    private sealed record LockedItem(int Pkid, string LabelZh, string LabelEn, string Route);

    public async Task<string?> SaveAsync(MenuAuthorizationRequest request)
    {
        await using var connection = await db.OpenAsync();
        await using var transaction = await connection.BeginTransactionAsync();

        // Lock every role, then every item, each in one order, so that saves wait for each other instead of
        // deadlocking and nothing named here is deleted or changed meanwhile. SQL decides which role an ID names,
        // since the column ignores case; from here on the role's own spelling is used. A role or item that is gone has
        // no assignments left to remove, so only adding to it is refused.
        var named = request.Add.Concat(request.Remove).ToList();
        var roles = new Dictionary<string, string>();
        foreach (var roleId in named.Select(a => a.RoleId).Distinct().Order(StringComparer.OrdinalIgnoreCase))
        {
            if (await connection.QuerySingleOrDefaultAsync<string>(
                    "SELECT RoleId FROM AppRole WITH (UPDLOCK) WHERE RoleId = @roleId", new { roleId }, transaction)
                is { } stored)
                roles[roleId] = stored;
            else if (request.Add.Any(a => a.RoleId == roleId))
                return $"角色「{roleId}」不存在，可能已被刪除";
        }

        var items = new Dictionary<int, LockedItem>();
        foreach (var pkid in named.Select(a => a.MenuItemPkid).Distinct().Order())
        {
            if (await connection.QuerySingleOrDefaultAsync<LockedItem>(
                    "SELECT pkid, LabelZh, LabelEn, Route FROM MenuItem WITH (UPDLOCK) WHERE pkid = @pkid",
                    new { pkid }, transaction)
                is { } stored)
                items[pkid] = stored;
            else if (request.Add.Any(a => a.MenuItemPkid == pkid))
                return $"選單項目（編號 {pkid}）不存在，可能已被刪除";
        }

        var add = request.Add.Select(a => (RoleId: roles[a.RoleId], a.MenuItemPkid)).Distinct().ToList();
        var remove = request.Remove
            .Where(a => roles.ContainsKey(a.RoleId) && items.ContainsKey(a.MenuItemPkid))
            .Select(a => (RoleId: roles[a.RoleId], a.MenuItemPkid)).Distinct().ToList();
        if (add.Intersect(remove).Any())
            return "同一個角色的同一個選單項目不可同時新增及移除";
        if (add.Any(a => a.RoleId == RoleNames.Admin))
            return $"{RoleNames.Admin} 角色一律可看到所有選單項目，不可指派";
        if (add.Select(a => items[a.MenuItemPkid]).FirstOrDefault(i => MenuPages.IsAdminOnly(i.Route)) is { } adminOnly)
            return $"「{adminOnly.LabelZh} {adminOnly.LabelEn}」僅限 {RoleNames.Admin} 角色使用，不可指派";

        foreach (var (roleId, menuItemPkid) in remove)
            await AppRoleMenuItems.DeleteAsync(connection, transaction, audit,
                "a.RoleId = @roleId AND a.MenuItemPkid = @menuItemPkid", new { roleId, menuItemPkid });
        foreach (var (roleId, menuItemPkid) in add)
            await AppRoleMenuItems.AddAsync(
                connection, transaction, audit, roleId, menuItemPkid, items[menuItemPkid].Route);

        await transaction.CommitAsync();
        return null;
    }
}
