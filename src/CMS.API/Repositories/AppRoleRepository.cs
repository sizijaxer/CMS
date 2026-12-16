using System.Data.Common;
using CMS.API.Data;
using CMS.API.Models;
using CMS.API.Services;
using Dapper;

namespace CMS.API.Repositories;

public class AppRoleRepository(IDbConnectionFactory db, IRowAuditWriter audit) : IAppRoleRepository
{
    private const string Table = "AppRole";

    /// <summary>The AppRole columns, in table order, for RowAudit. The assigned users (AppUserRole) are not among them.</summary>
    private sealed class AuditRow
    {
        public int Pkid { get; set; }
        public string RoleId { get; set; } = "";
        public string RoleName { get; set; } = "";
        public int PermissionLevel { get; set; }
        public string? Description { get; set; }
    }

    private static Task<AuditRow?> ReadAuditRowAsync(DbConnection connection, DbTransaction transaction, string roleId) =>
        AuditSnapshot.ReadAsync<AuditRow>(connection, transaction, Table, "RoleId = @roleId", new { roleId });

    private const string SelectSql = """
        SELECT r.pkid, r.RoleId, r.RoleName, r.PermissionLevel, r.Description,
               (SELECT COUNT(*) FROM AppUserRole ur WHERE ur.RoleId = r.RoleId) AS UserCount
        FROM AppRole r
        """;

    public async Task<IEnumerable<AppRole>> QueryAsync(AppRoleQuery query)
    {
        await using var connection = await db.OpenAsync();
        return await connection.QueryAsync<AppRole>($"""
            {SelectSql}
            WHERE (@Keyword IS NULL OR r.RoleId LIKE @Keyword OR r.RoleName LIKE @Keyword OR r.Description LIKE @Keyword)
              AND (@PermissionLevel IS NULL OR r.PermissionLevel = @PermissionLevel)
            ORDER BY r.RoleId
            """,
            new { Keyword = SqlHelper.ToLikePattern(query.Keyword), query.PermissionLevel });
    }

    public async Task<AppRole?> GetAsync(string roleId)
    {
        await using var connection = await db.OpenAsync();
        var role = await connection.QuerySingleOrDefaultAsync<AppRole>(
            $"{SelectSql} WHERE r.RoleId = @roleId", new { roleId });

        if (role is not null)
        {
            role.Users = (await connection.QueryAsync<AppUserLookup>("""
                SELECT u.UserId, u.UserName, u.IsActive
                FROM AppUserRole ur
                JOIN AppUser u ON u.UserId = ur.UserId
                WHERE ur.RoleId = @roleId
                ORDER BY u.UserName, u.UserId
                """, new { roleId })).AsList();
        }

        return role;
    }

    public async Task CreateAsync(AppRoleRequest request)
    {
        await using var connection = await db.OpenAsync();
        await using var transaction = await connection.BeginTransactionAsync();

        await connection.ExecuteAsync("""
            INSERT INTO AppRole (RoleId, RoleName, PermissionLevel, Description)
            VALUES (@RoleId, @RoleName, @PermissionLevel, @Description)
            """, request, transaction);
        await InsertUsersAsync(connection, transaction, request);
        var row = await ReadAuditRowAsync(connection, transaction, request.RoleId);
        await audit.LogInsertAsync(Table, row!, connection, transaction);

        await transaction.CommitAsync();
    }

    public async Task<bool> UpdateAsync(AppRoleRequest request)
    {
        await using var connection = await db.OpenAsync();
        await using var transaction = await connection.BeginTransactionAsync();
        var before = await ReadAuditRowAsync(connection, transaction, request.RoleId);
        if (before is null)
            return false;

        await connection.ExecuteAsync("""
            UPDATE AppRole
            SET RoleName = @RoleName, PermissionLevel = @PermissionLevel, Description = @Description
            WHERE RoleId = @RoleId
            """, request, transaction);
        await connection.ExecuteAsync(
            "DELETE FROM AppUserRole WHERE RoleId = @RoleId", new { request.RoleId }, transaction);
        await InsertUsersAsync(connection, transaction, request);
        var after = await ReadAuditRowAsync(connection, transaction, request.RoleId);
        await audit.LogUpdateAsync(Table, before, after!, connection, transaction);

        await transaction.CommitAsync();
        return true;
    }

    public async Task<bool> DeleteAsync(string roleId)
    {
        await using var connection = await db.OpenAsync();
        await using var transaction = await connection.BeginTransactionAsync();
        var row = await ReadAuditRowAsync(connection, transaction, roleId);
        if (row is null)
            return false;

        await AppRoleMenuItems.DeleteAsync(connection, transaction, audit, "a.RoleId = @roleId", new { roleId });
        await connection.ExecuteAsync("DELETE FROM AppRole WHERE RoleId = @roleId", new { roleId }, transaction);
        await audit.LogDeleteAsync(Table, row, connection, transaction);
        await transaction.CommitAsync();
        return true;
    }

    private static Task<int> InsertUsersAsync(
        DbConnection connection, DbTransaction transaction, AppRoleRequest request) =>
        connection.ExecuteAsync(
            "INSERT INTO AppUserRole (UserId, RoleId) VALUES (@UserId, @RoleId)",
            request.UserIds
                .Distinct(StringComparer.OrdinalIgnoreCase)
                .Select(userId => new { UserId = userId, request.RoleId }),
            transaction);
}
