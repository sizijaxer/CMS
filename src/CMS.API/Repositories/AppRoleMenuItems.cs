using System.Data.Common;
using CMS.API.Data;
using CMS.API.Services;
using Dapper;

namespace CMS.API.Repositories;

/// <summary>
/// Adds and deletes menu assignments (AppRoleMenuItem) with one RowAudit row each, described as "role: page"
/// (<c>User: /courses</c>), in the caller's transaction. Lock the role or item first (an update lock on its row):
/// that is what keeps an assignment from being added or deleted meanwhile.
/// </summary>
public static class AppRoleMenuItems
{
    private const string Table = "AppRoleMenuItem";

    /// <summary>The AppRoleMenuItem columns, in table order, for RowAudit.</summary>
    private sealed class AuditRow
    {
        public int Pkid { get; set; }
        public string RoleId { get; set; } = "";
        public int MenuItemPkid { get; set; }
    }

    private static Task<AuditRow?> ReadAuditRowAsync(
        DbConnection connection, DbTransaction transaction, string roleId, int menuItemPkid) =>
        AuditSnapshot.ReadAsync<AuditRow>(connection, transaction, Table,
            "RoleId = @roleId AND MenuItemPkid = @menuItemPkid", new { roleId, menuItemPkid });

    private static string Describe(string roleId, string route) => $"{roleId}: {route}";

    /// <summary>Does nothing, and writes no audit row, if the role already has the item.</summary>
    public static async Task AddAsync(
        DbConnection connection, DbTransaction transaction, IRowAuditWriter audit,
        string roleId, int menuItemPkid, string route)
    {
        var added = await connection.ExecuteAsync("""
            INSERT INTO AppRoleMenuItem (RoleId, MenuItemPkid)
            SELECT @roleId, @menuItemPkid
            WHERE NOT EXISTS (SELECT 1 FROM AppRoleMenuItem WHERE RoleId = @roleId AND MenuItemPkid = @menuItemPkid)
            """, new { roleId, menuItemPkid }, transaction);
        if (added == 0)
            return;

        var row = await ReadAuditRowAsync(connection, transaction, roleId, menuItemPkid);
        await audit.LogInsertAsync(Table, row!, connection, transaction, Describe(roleId, route));
    }

    private const string SelectAssignments = """
        SELECT a.RoleId, a.MenuItemPkid, i.Route
        FROM AppRoleMenuItem a
        JOIN MenuItem i ON i.pkid = a.MenuItemPkid
        """;
    private const string OrderAssignments = " ORDER BY a.RoleId, a.MenuItemPkid";

    /// <summary>Deletes the role's assignment of the item, if it has one.</summary>
    public static Task DeleteAsync(
        DbConnection connection, DbTransaction transaction, IRowAuditWriter audit, string roleId, int menuItemPkid) =>
        DeleteSelectedAsync(connection, transaction, audit,
            SelectAssignments + " WHERE a.RoleId = @roleId AND a.MenuItemPkid = @menuItemPkid" + OrderAssignments,
            new { roleId, menuItemPkid });

    /// <summary>Deletes every assignment of one role.</summary>
    public static Task DeleteByRoleAsync(
        DbConnection connection, DbTransaction transaction, IRowAuditWriter audit, string roleId) =>
        DeleteSelectedAsync(connection, transaction, audit,
            SelectAssignments + " WHERE a.RoleId = @roleId" + OrderAssignments, new { roleId });

    /// <summary>Deletes every assignment of one menu item.</summary>
    public static Task DeleteByMenuItemAsync(
        DbConnection connection, DbTransaction transaction, IRowAuditWriter audit, int menuItemPkid) =>
        DeleteSelectedAsync(connection, transaction, audit,
            SelectAssignments + " WHERE a.MenuItemPkid = @menuItemPkid" + OrderAssignments, new { menuItemPkid });

    /// <param name="select">One of the constant queries above. Private, so no caller can pass its own SQL.</param>
    private static async Task DeleteSelectedAsync(
        DbConnection connection, DbTransaction transaction, IRowAuditWriter audit, string select, object param)
    {
        var assignments = await connection.QueryAsync<(string RoleId, int MenuItemPkid, string Route)>(
            select, param, transaction);

        foreach (var (roleId, menuItemPkid, route) in assignments)
        {
            var row = await ReadAuditRowAsync(connection, transaction, roleId, menuItemPkid);
            if (row is null)
                continue; // deleted from the other side (role or item) since the query

            await connection.ExecuteAsync(
                "DELETE FROM AppRoleMenuItem WHERE RoleId = @RoleId AND MenuItemPkid = @MenuItemPkid", row, transaction);
            await audit.LogDeleteAsync(Table, row, connection, transaction, Describe(roleId, route));
        }
    }
}
