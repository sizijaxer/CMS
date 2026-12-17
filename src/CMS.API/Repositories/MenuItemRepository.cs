using System.Data.Common;
using CMS.API.Data;
using CMS.API.Models;
using CMS.API.Services;
using Dapper;

namespace CMS.API.Repositories;

/// <summary>
/// Every write locks what it needs before it changes anything, always in the order AppRole, MenuGroup, MenuItem, as the
/// other menu and role writes do: so they wait for each other instead of deadlocking.
/// </summary>
public class MenuItemRepository(IDbConnectionFactory db, IRowAuditWriter audit) : IMenuItemRepository
{
    private const string Table = "MenuItem";

    /// <summary>The MenuItem columns, in table order, for RowAudit.</summary>
    private sealed class AuditRow
    {
        public int Pkid { get; set; }
        public int MenuGroupPkid { get; set; }
        public string LabelZh { get; set; } = "";
        public string LabelEn { get; set; } = "";
        public string Route { get; set; } = "";
        public string Icon { get; set; } = "";
        public int DisplayOrder { get; set; }
    }

    private static Task<AuditRow?> ReadAuditRowAsync(DbConnection connection, DbTransaction transaction, int? pkid) =>
        AuditSnapshot.ReadAsync<AuditRow>(connection, transaction, Table, "pkid = @pkid", new { pkid });

    private sealed record ItemRow(int Pkid, int MenuGroupPkid, string Route, int DisplayOrder);

    /// <summary>Every item in menu order. Locks the table, so that pages stay unique and places stay apart.</summary>
    private static async Task<List<ItemRow>> LockItemsAsync(DbConnection connection, DbTransaction transaction) =>
        (await connection.QueryAsync<ItemRow>("""
            SELECT pkid, MenuGroupPkid, Route, DisplayOrder
            FROM MenuItem WITH (TABLOCK, UPDLOCK, HOLDLOCK)
            ORDER BY DisplayOrder, pkid
            """, transaction: transaction)).AsList();

    /// <summary>False if there is no such group; else it stays until the transaction ends.</summary>
    private static async Task<bool> LockGroupAsync(DbConnection connection, DbTransaction transaction, int pkid) =>
        await connection.QuerySingleOrDefaultAsync<int?>(
            "SELECT pkid FROM MenuGroup WITH (UPDLOCK, HOLDLOCK) WHERE pkid = @pkid", new { pkid }, transaction) is not null;

    private static int LastPlace(IEnumerable<ItemRow> items, int groupPkid) =>
        items.Where(i => i.MenuGroupPkid == groupPkid).Select(i => i.DisplayOrder).DefaultIfEmpty(0).Max() + 1;

    private static bool SamePage(string route, string other) => route.Equals(other, StringComparison.OrdinalIgnoreCase);

    public async Task<MenuItemDetail?> GetAsync(int pkid)
    {
        await using var connection = await db.OpenAsync();
        return await connection.QuerySingleOrDefaultAsync<MenuItemDetail>("""
            SELECT pkid, MenuGroupPkid, LabelZh, LabelEn, Route, Icon, DisplayOrder
            FROM MenuItem
            WHERE pkid = @pkid
            """, new { pkid });
    }

    public async Task<(MenuItemResult Result, int Pkid)> CreateAsync(MenuItemRequest request)
    {
        var groupPkid = request.MenuGroupPkid!.Value; // [Required]
        await using var connection = await db.OpenAsync();
        await using var transaction = await connection.BeginTransactionAsync();
        if (!await LockGroupAsync(connection, transaction, groupPkid))
            return (MenuItemResult.GroupNotFound, 0);
        var items = await LockItemsAsync(connection, transaction);
        if (items.Any(i => SamePage(i.Route, request.Route)))
            return (MenuItemResult.PageInUse, 0);

        var pkid = await connection.QuerySingleAsync<int>("""
            INSERT INTO MenuItem (MenuGroupPkid, LabelZh, LabelEn, Route, Icon, DisplayOrder)
            VALUES (@MenuGroupPkid, @LabelZh, @LabelEn, @Route, @Icon, @DisplayOrder);
            SELECT CAST(SCOPE_IDENTITY() AS int);
            """,
            new
            {
                request.MenuGroupPkid, request.LabelZh, request.LabelEn, request.Route, request.Icon,
                DisplayOrder = LastPlace(items, groupPkid),
            }, transaction);
        var row = await ReadAuditRowAsync(connection, transaction, pkid);
        await audit.LogInsertAsync(Table, row!, connection, transaction);
        await transaction.CommitAsync();
        return (MenuItemResult.Saved, pkid);
    }

    public async Task<MenuItemResult> UpdateAsync(MenuItemRequest request)
    {
        var groupPkid = request.MenuGroupPkid!.Value; // [Required]
        await using var connection = await db.OpenAsync();
        await using var transaction = await connection.BeginTransactionAsync();
        var groupExists = await LockGroupAsync(connection, transaction, groupPkid);
        var items = await LockItemsAsync(connection, transaction);
        var before = await ReadAuditRowAsync(connection, transaction, request.Pkid);
        if (before is null)
            return MenuItemResult.NotFound;
        if (!groupExists)
            return MenuItemResult.GroupNotFound;
        if (!SamePage(before.Route, request.Route))
        {
            if (MenuPages.IsProtected(before.Route))
                return MenuItemResult.Protected;
            if (items.Any(i => SamePage(i.Route, request.Route)))
                return MenuItemResult.PageInUse;
            if (MenuPages.IsAdminOnly(request.Route) && await IsAssignedAsync(connection, transaction, before.Pkid))
                return MenuItemResult.AssignedToRoles;
        }

        await connection.ExecuteAsync("""
            UPDATE MenuItem
            SET MenuGroupPkid = @MenuGroupPkid, LabelZh = @LabelZh, LabelEn = @LabelEn, Route = @Route, Icon = @Icon,
                DisplayOrder = @DisplayOrder
            WHERE pkid = @Pkid
            """,
            new
            {
                request.MenuGroupPkid, request.LabelZh, request.LabelEn, request.Route, request.Icon, request.Pkid,
                DisplayOrder = request.MenuGroupPkid == before.MenuGroupPkid
                    ? before.DisplayOrder
                    : LastPlace(items, groupPkid),
            }, transaction);
        var after = await ReadAuditRowAsync(connection, transaction, request.Pkid);
        await audit.LogUpdateAsync(Table, before, after!, connection, transaction);
        await transaction.CommitAsync();
        return MenuItemResult.Saved;
    }

    private static async Task<bool> IsAssignedAsync(DbConnection connection, DbTransaction transaction, int pkid) =>
        await connection.ExecuteScalarAsync<bool>("""
            SELECT CASE WHEN EXISTS (SELECT 1 FROM AppRoleMenuItem WHERE MenuItemPkid = @pkid) THEN 1 ELSE 0 END
            """, new { pkid }, transaction);

    public async Task<bool> MoveAsync(int pkid, bool up)
    {
        await using var connection = await db.OpenAsync();
        await using var transaction = await connection.BeginTransactionAsync();
        var items = await LockItemsAsync(connection, transaction);
        if (items.Find(i => i.Pkid == pkid) is not { } moved)
            return false;

        var siblings = items
            .Where(i => i.MenuGroupPkid == moved.MenuGroupPkid)
            .Select(i => new MenuPlace(i.Pkid, i.DisplayOrder))
            .ToList();
        foreach (var place in MenuOrder.Move(siblings, pkid, up))
        {
            var before = await ReadAuditRowAsync(connection, transaction, place.Pkid);
            await connection.ExecuteAsync(
                "UPDATE MenuItem SET DisplayOrder = @DisplayOrder WHERE pkid = @Pkid", place, transaction);
            var after = await ReadAuditRowAsync(connection, transaction, place.Pkid);
            await audit.LogUpdateAsync(Table, before!, after!, connection, transaction);
        }

        await transaction.CommitAsync();
        return true;
    }

    public async Task<MenuItemResult> DeleteAsync(int pkid)
    {
        await using var connection = await db.OpenAsync();
        await using var transaction = await connection.BeginTransactionAsync();
        // Holds off every save of assignments and every role delete: they lock their roles first, and the delete below
        // reads the assignments of all roles.
        await connection.ExecuteScalarAsync<int>(
            "SELECT COUNT(*) FROM AppRole WITH (TABLOCKX, HOLDLOCK)", transaction: transaction);
        await LockItemsAsync(connection, transaction);
        var row = await ReadAuditRowAsync(connection, transaction, pkid);
        if (row is null)
            return MenuItemResult.NotFound;
        if (MenuPages.IsProtected(row.Route))
            return MenuItemResult.Protected;

        await AppRoleMenuItems.DeleteByMenuItemAsync(connection, transaction, audit, pkid);
        await connection.ExecuteAsync("DELETE FROM MenuItem WHERE pkid = @pkid", new { pkid }, transaction);
        await audit.LogDeleteAsync(Table, row, connection, transaction);
        await transaction.CommitAsync();
        return MenuItemResult.Saved;
    }
}
