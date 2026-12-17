using System.Data.Common;
using CMS.API.Data;
using CMS.API.Models;
using CMS.API.Services;
using Dapper;

namespace CMS.API.Repositories;

/// <summary>
/// The AppUser columns, in table order, for RowAudit; also used by <see cref="AuthRepository"/>. PasswordHash is
/// compared only: RowAudit gets the column name when it changes, never the value (UserId is the first string column).
/// </summary>
internal sealed class AppUserAuditRow
{
    public const string Table = "AppUser";

    public int Pkid { get; set; }
    public string UserId { get; set; } = "";
    public string UserName { get; set; } = "";
    public bool IsActive { get; set; }
    public string PasswordHash { get; set; } = "";
    public DateTime? PasswordUpdatedTime { get; set; }

    /// <summary>
    /// The row with this UserId, compared as the column compares it (case-insensitive) unless <paramref name="exact"/>.
    /// </summary>
    public static Task<AppUserAuditRow?> ReadAsync(
        DbConnection connection, DbTransaction transaction, string userId, bool exact = false) =>
        AuditSnapshot.ReadAsync<AppUserAuditRow>(
            connection, transaction, Table,
            exact ? "UserId = @userId COLLATE Latin1_General_100_BIN2" : "UserId = @userId", new { userId });
}

public class AppUserRepository(
    IDbConnectionFactory db, IDefaultPasswordProvider defaultPassword, IRowAuditWriter audit) : IAppUserRepository
{
    private const string Table = AppUserAuditRow.Table;

    // PasswordHash is never selected.
    private const string SelectSql = """
        SELECT u.pkid, u.UserId, u.UserName, u.IsActive, u.PasswordUpdatedTime
        FROM AppUser u
        """;

    private const string RolesSql = """
        SELECT ur.UserId, r.RoleId, r.RoleName
        FROM AppUserRole ur
        JOIN AppRole r ON r.RoleId = ur.RoleId
        ORDER BY r.RoleName, r.RoleId
        """;

    private sealed record UserRole(string UserId, string RoleId, string RoleName);

    public async Task<IEnumerable<AppUser>> QueryAsync(AppUserQuery query)
    {
        await using var connection = await db.OpenAsync();
        var users = (await connection.QueryAsync<AppUser>($"""
            {SelectSql}
            WHERE (@Keyword IS NULL OR u.UserId LIKE @Keyword OR u.UserName LIKE @Keyword)
              AND (@IsActive IS NULL OR u.IsActive = @IsActive)
              AND (@RoleId IS NULL OR EXISTS (
                    SELECT 1 FROM AppUserRole ur WHERE ur.UserId = u.UserId AND ur.RoleId = @RoleId))
            ORDER BY u.UserId
            """,
            new { Keyword = SqlHelper.ToLikePattern(query.Keyword), query.IsActive, query.RoleId })).AsList();

        var rolesByUser = (await connection.QueryAsync<UserRole>(RolesSql))
            .ToLookup(r => r.UserId, StringComparer.OrdinalIgnoreCase);
        foreach (var user in users)
            user.Roles = ToLookups(rolesByUser[user.UserId]);

        return users;
    }

    public async Task<AppUser?> GetAsync(string userId)
    {
        await using var connection = await db.OpenAsync();
        var user = await connection.QuerySingleOrDefaultAsync<AppUser>(
            $"{SelectSql} WHERE u.UserId = @userId", new { userId });

        if (user is not null)
        {
            user.Roles = ToLookups((await connection.QueryAsync<UserRole>(RolesSql))
                .Where(r => string.Equals(r.UserId, user.UserId, StringComparison.OrdinalIgnoreCase)));
        }

        return user;
    }

    public async Task CreateAsync(AppUserRequest request)
    {
        // Resolved first: a missing default password must save nothing.
        var passwordHash = await defaultPassword.GetDefaultPasswordHashAsync();

        await using var connection = await db.OpenAsync();
        await using var transaction = await connection.BeginTransactionAsync();

        await connection.ExecuteAsync("""
            INSERT INTO AppUser (UserId, UserName, IsActive, PasswordHash, PasswordUpdatedTime)
            VALUES (@UserId, @UserName, @IsActive, @PasswordHash, GETDATE())
            """, new { request.UserId, request.UserName, request.IsActive, PasswordHash = passwordHash }, transaction);
        await InsertRolesAsync(connection, transaction, request);
        var row = await AppUserAuditRow.ReadAsync(connection, transaction, request.UserId);
        await audit.LogInsertAsync(Table, row!, connection, transaction);

        await transaction.CommitAsync();
    }

    public async Task<bool> UpdateAsync(AppUserRequest request)
    {
        await using var connection = await db.OpenAsync();
        await using var transaction = await connection.BeginTransactionAsync();
        var before = await AppUserAuditRow.ReadAsync(connection, transaction, request.UserId);
        if (before is null)
            return false;

        await connection.ExecuteAsync("""
            UPDATE AppUser SET UserName = @UserName, IsActive = @IsActive WHERE UserId = @UserId
            """, new { request.UserId, request.UserName, request.IsActive }, transaction);
        await connection.ExecuteAsync(
            "DELETE FROM AppUserRole WHERE UserId = @UserId", new { request.UserId }, transaction);
        await InsertRolesAsync(connection, transaction, request);
        var after = await AppUserAuditRow.ReadAsync(connection, transaction, request.UserId);
        await audit.LogUpdateAsync(Table, before, after!, connection, transaction);

        await transaction.CommitAsync();
        return true;
    }

    public async Task<bool> DeleteAsync(string userId)
    {
        await using var connection = await db.OpenAsync();
        await using var transaction = await connection.BeginTransactionAsync();
        var row = await AppUserAuditRow.ReadAsync(connection, transaction, userId);
        if (row is null)
            return false;

        // A report key goes with its user; roles and token usage still block the delete (foreign keys).
        await ReportKeyRepository.DeleteForUserAsync(connection, transaction, audit, row.UserId);
        await connection.ExecuteAsync("DELETE FROM AppUser WHERE UserId = @userId", new { userId }, transaction);
        await audit.LogDeleteAsync(Table, row, connection, transaction);
        await transaction.CommitAsync();
        return true;
    }

    public async Task<bool> ResetPasswordAsync(string userId)
    {
        var passwordHash = await defaultPassword.GetDefaultPasswordHashAsync();

        await using var connection = await db.OpenAsync();
        await using var transaction = await connection.BeginTransactionAsync();
        var before = await AppUserAuditRow.ReadAsync(connection, transaction, userId);
        if (before is null)
            return false;

        await connection.ExecuteAsync("""
            UPDATE AppUser SET PasswordHash = @passwordHash, PasswordUpdatedTime = GETDATE()
            WHERE UserId = @userId
            """, new { passwordHash, userId }, transaction);
        var after = await AppUserAuditRow.ReadAsync(connection, transaction, userId);
        await audit.LogUpdateAsync(Table, before, after!, connection, transaction);
        await transaction.CommitAsync();
        return true;
    }

    private static List<AppRoleLookup> ToLookups(IEnumerable<UserRole> roles) =>
        roles.Select(r => new AppRoleLookup { RoleId = r.RoleId, RoleName = r.RoleName }).ToList();

    private static Task<int> InsertRolesAsync(
        DbConnection connection, DbTransaction transaction, AppUserRequest request) =>
        connection.ExecuteAsync(
            "INSERT INTO AppUserRole (UserId, RoleId) VALUES (@UserId, @RoleId)",
            request.RoleIds
                .Distinct(StringComparer.OrdinalIgnoreCase)
                .Select(roleId => new { request.UserId, RoleId = roleId }),
            transaction);
}
