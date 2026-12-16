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

    /// <summary>Deletes every assignment <paramref name="where"/> selects, such as one role's or one item's.</summary>
    /// <param name="where">SQL over <c>a</c>, the AppRoleMenuItem row: <c>a.RoleId = @roleId</c>.</param>
    public static async Task DeleteAsync(
        DbConnection connection, DbTransaction transaction, IRowAuditWriter audit, string where, object param)
    {
        var assignments = await connection.QueryAsync<(string RoleId, int MenuItemPkid, string Route)>($"""
            SELECT a.RoleId, a.MenuItemPkid, i.Route
            FROM AppRoleMenuItem a
            JOIN MenuItem i ON i.pkid = a.MenuItemPkid
            WHERE {where}
            ORDER BY a.RoleId, a.MenuItemPkid
            """, param, transaction);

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
