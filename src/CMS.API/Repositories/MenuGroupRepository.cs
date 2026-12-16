using System.Data.Common;
using CMS.API.Data;
using CMS.API.Models;
using CMS.API.Services;
using Dapper;

namespace CMS.API.Repositories;

public interface IMenuGroupRepository
{
    /// <summary>Every group in menu order, empty ones included, with its items in menu order.</summary>
    Task<IReadOnlyList<MenuGroupNode>> GetAllAsync();

    Task<MenuGroupNode?> GetAsync(int pkid);

    /// <summary>Adds the group after the others and returns its pkid.</summary>
    Task<int> CreateAsync(MenuGroupRequest request);

    /// <summary>Changes the labels; false if there is no such group.</summary>
    Task<bool> UpdateAsync(MenuGroupRequest request);

    /// <summary>
    /// Moves the group one place up or down; at the edge nothing changes. False if there is no such group.
    /// </summary>
    Task<bool> MoveAsync(int pkid, bool up);

    /// <summary>False if there is no such group. A group with items fails on the foreign key.</summary>
    Task<bool> DeleteAsync(int pkid);
}

public class MenuGroupRepository(IDbConnectionFactory db, IRowAuditWriter audit) : IMenuGroupRepository
{
    private const string Table = "MenuGroup";

    /// <summary>The MenuGroup columns, in table order, for RowAudit.</summary>
    private sealed class AuditRow
    {
        public int Pkid { get; set; }
        public string LabelZh { get; set; } = "";
        public string LabelEn { get; set; } = "";
        public int DisplayOrder { get; set; }
    }

    private static Task<AuditRow?> ReadAuditRowAsync(DbConnection connection, DbTransaction transaction, int pkid) =>
        AuditSnapshot.ReadAsync<AuditRow>(connection, transaction, Table, "pkid = @pkid", new { pkid });

    private sealed record GroupRow(int Pkid, string LabelZh, string LabelEn, int DisplayOrder);

    private sealed record ItemRow(
        int MenuGroupPkid, int Pkid, string LabelZh, string LabelEn, string Route, string Icon, int DisplayOrder);

    public Task<IReadOnlyList<MenuGroupNode>> GetAllAsync() => ReadAsync(null);

    public async Task<MenuGroupNode?> GetAsync(int pkid) => (await ReadAsync(pkid)).SingleOrDefault();

    private async Task<IReadOnlyList<MenuGroupNode>> ReadAsync(int? pkid)
    {
        await using var connection = await db.OpenAsync();
        await using var results = await connection.QueryMultipleAsync("""
            SELECT pkid, LabelZh, LabelEn, DisplayOrder
            FROM MenuGroup
            WHERE @pkid IS NULL OR pkid = @pkid
            ORDER BY DisplayOrder, pkid;

            SELECT MenuGroupPkid, pkid, LabelZh, LabelEn, Route, Icon, DisplayOrder
            FROM MenuItem
            WHERE @pkid IS NULL OR MenuGroupPkid = @pkid
            ORDER BY DisplayOrder, pkid;
            """, new { pkid });
        var groups = await results.ReadAsync<GroupRow>();
        var items = (await results.ReadAsync<ItemRow>()).ToLookup(
            i => i.MenuGroupPkid,
            i => new MenuGroupItem(i.Pkid, i.LabelZh, i.LabelEn, i.Route, i.Icon, i.DisplayOrder));
        return groups
            .Select(g => new MenuGroupNode(g.Pkid, g.LabelZh, g.LabelEn, g.DisplayOrder, items[g.Pkid].ToList()))
            .ToList();
    }

    public async Task<int> CreateAsync(MenuGroupRequest request)
    {
        await using var connection = await db.OpenAsync();
        await using var transaction = await connection.BeginTransactionAsync();
        // The locks keep two groups added at the same time from taking the same place.
        var pkid = await connection.QuerySingleAsync<int>("""
            INSERT INTO MenuGroup (LabelZh, LabelEn, DisplayOrder)
            SELECT @LabelZh, @LabelEn, ISNULL(MAX(DisplayOrder), 0) + 1 FROM MenuGroup WITH (UPDLOCK, HOLDLOCK);
            SELECT CAST(SCOPE_IDENTITY() AS int);
            """, request, transaction);
        var row = await ReadAuditRowAsync(connection, transaction, pkid);
        await audit.LogInsertAsync(Table, row!, connection, transaction);
        await transaction.CommitAsync();
        return pkid;
    }

    public async Task<bool> UpdateAsync(MenuGroupRequest request)
    {
        await using var connection = await db.OpenAsync();
        await using var transaction = await connection.BeginTransactionAsync();
        var before = await ReadAuditRowAsync(connection, transaction, request.Pkid);
        if (before is null)
            return false;

        await connection.ExecuteAsync(
            "UPDATE MenuGroup SET LabelZh = @LabelZh, LabelEn = @LabelEn WHERE pkid = @Pkid", request, transaction);
        var after = await ReadAuditRowAsync(connection, transaction, request.Pkid);
        await audit.LogUpdateAsync(Table, before, after!, connection, transaction);
        await transaction.CommitAsync();
        return true;
    }

    /// <summary>
    /// The groups keep the DisplayOrder values they have, given out again in the new order. Values are raised only where
    /// equal ones would leave the old order, and each changed group gets its own RowAudit Update row.
    /// </summary>
    public async Task<bool> MoveAsync(int pkid, bool up)
    {
        await using var connection = await db.OpenAsync();
        await using var transaction = await connection.BeginTransactionAsync();
        // Locks the whole table, so moves made at the same time follow one another.
        var groups = (await connection.QueryAsync<GroupRow>("""
            SELECT pkid, LabelZh, LabelEn, DisplayOrder
            FROM MenuGroup WITH (UPDLOCK, HOLDLOCK)
            ORDER BY DisplayOrder, pkid
            """, transaction: transaction)).AsList();
        var from = groups.FindIndex(g => g.Pkid == pkid);
        if (from < 0)
            return false;
        var to = up ? from - 1 : from + 1;
        if (to < 0 || to >= groups.Count)
            return true;

        var places = groups.Select(g => g.DisplayOrder).ToList();
        (groups[from], groups[to]) = (groups[to], groups[from]);
        for (var i = 0; i < groups.Count; i++)
        {
            // Rows sort by DisplayOrder, then pkid: an equal value is enough only after a smaller pkid.
            if (i > 0)
                places[i] = Math.Max(places[i], places[i - 1] + (groups[i - 1].Pkid < groups[i].Pkid ? 0 : 1));
            var group = groups[i];
            if (group.DisplayOrder == places[i])
                continue;

            var before = await ReadAuditRowAsync(connection, transaction, group.Pkid);
            await connection.ExecuteAsync(
                "UPDATE MenuGroup SET DisplayOrder = @DisplayOrder WHERE pkid = @Pkid",
                new { DisplayOrder = places[i], group.Pkid }, transaction);
            var after = await ReadAuditRowAsync(connection, transaction, group.Pkid);
            await audit.LogUpdateAsync(Table, before!, after!, connection, transaction);
        }

        await transaction.CommitAsync();
        return true;
    }

    public async Task<bool> DeleteAsync(int pkid)
    {
        await using var connection = await db.OpenAsync();
        await using var transaction = await connection.BeginTransactionAsync();
        var row = await ReadAuditRowAsync(connection, transaction, pkid);
        if (row is null)
            return false;

        await connection.ExecuteAsync("DELETE FROM MenuGroup WHERE pkid = @pkid", new { pkid }, transaction);
        await audit.LogDeleteAsync(Table, row, connection, transaction);
        await transaction.CommitAsync();
        return true;
    }
}
