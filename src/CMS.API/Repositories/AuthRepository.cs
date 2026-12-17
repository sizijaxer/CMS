using System.Data.Common;
using System.Security.Cryptography;
using System.Text;
using CMS.API.Data;
using CMS.API.Services;
using Dapper;

namespace CMS.API.Repositories;

public class AuthRepository(IDbConnectionFactory db, IRowAuditWriter audit) : IAuthRepository
{
    private sealed record Candidate(string UserId, string UserName, bool IsActive, string PasswordHash, DateTime? PasswordUpdatedTime);

    private sealed record StoredPassword(string PasswordHash, DateTime? PasswordUpdatedTime, string? ConfigValue);

    public async Task<AuthenticatedUser?> AuthenticateAsync(string userId, string password)
    {
        await using var connection = await db.OpenAsync();
        var candidate = await connection.QuerySingleOrDefaultAsync<Candidate>(
            "SELECT UserId, UserName, IsActive, PasswordHash, PasswordUpdatedTime FROM AppUser WHERE UserId = @userId",
            new { userId });

        // The column collation is case-insensitive and '=' ignores trailing spaces; "exact" means ordinal here.
        // The hash is computed even for an unknown user, so the response time does not reveal which check failed.
        var hash = Encoding.UTF8.GetBytes(DefaultPasswordProvider.Hash(password));
        var stored = Encoding.UTF8.GetBytes(candidate?.PasswordHash.ToLowerInvariant() ?? "");
        var passwordMatches = CryptographicOperations.FixedTimeEquals(hash, stored);

        if (candidate is null || !candidate.IsActive || !passwordMatches ||
            !string.Equals(candidate.UserId, userId, StringComparison.Ordinal))
            return null;

        return await WithRolesAsync(connection, candidate);
    }

    public async Task<AuthenticatedUser?> GetUserAsync(string userId)
    {
        await using var connection = await db.OpenAsync();
        var user = await connection.QuerySingleOrDefaultAsync<Candidate>("""
            SELECT UserId, UserName, IsActive, PasswordHash, PasswordUpdatedTime FROM AppUser
            WHERE UserId = @userId COLLATE Latin1_General_100_BIN2 AND IsActive = 1
            """, new { userId });
        return user is null ? null : await WithRolesAsync(connection, user);
    }

    public async Task<PasswordState?> GetPasswordStateAsync(string userId)
    {
        await using var connection = await db.OpenAsync();
        var stored = await connection.QuerySingleOrDefaultAsync<StoredPassword>("""
            SELECT PasswordHash, PasswordUpdatedTime,
                (SELECT configValue FROM SysConfig WHERE configKey = N'appConfig') AS ConfigValue
            FROM AppUser WHERE UserId = @userId COLLATE Latin1_General_100_BIN2
            """, new { userId });
        return stored is null
            ? null
            : new PasswordState(
                stored.PasswordUpdatedTime, DefaultPasswordProvider.IsDefaultHash(stored.PasswordHash, stored.ConfigValue));
    }

    private static async Task<AuthenticatedUser> WithRolesAsync(DbConnection connection, Candidate user)
    {
        var roleIds = (await connection.QueryAsync<string>(
            "SELECT RoleId FROM AppUserRole WHERE UserId = @userId ORDER BY RoleId",
            new { userId = user.UserId })).AsList();

        return new AuthenticatedUser(user.UserId, user.UserName, roleIds, user.PasswordUpdatedTime);
    }

    public async Task<bool> UpdateUserNameAsync(string userId, string userName)
    {
        // COLLATE: the column ignores case, but the token's UserId names exactly one user.
        return await UpdateAuditedAsync(userId, """
            UPDATE AppUser SET UserName = @userName
            WHERE UserId = @userId COLLATE Latin1_General_100_BIN2 AND IsActive = 1
            """, new { userId, userName });
    }

    public async Task<string?> GetPasswordHashAsync(string userId)
    {
        await using var connection = await db.OpenAsync();
        return await connection.QuerySingleOrDefaultAsync<string>("""
            SELECT PasswordHash FROM AppUser
            WHERE UserId = @userId COLLATE Latin1_General_100_BIN2 AND IsActive = 1
            """, new { userId });
    }

    public Task<bool> SetPasswordHashAsync(string userId, string expectedHash, string newHash) =>
        UpdateAuditedAsync(userId, """
            UPDATE AppUser SET PasswordHash = @newHash, PasswordUpdatedTime = GETDATE()
            WHERE UserId = @userId COLLATE Latin1_General_100_BIN2 AND IsActive = 1
              AND PasswordHash = @expectedHash COLLATE Latin1_General_100_BIN2
            """, new { userId, expectedHash, newHash });

    /// <summary>Runs an UPDATE of the user's own AppUser row and writes its RowAudit row; false if it changed no row.</summary>
    private async Task<bool> UpdateAuditedAsync(string userId, string updateSql, object param)
    {
        await using var connection = await db.OpenAsync();
        await using var transaction = await connection.BeginTransactionAsync();
        var before = await AppUserAuditRow.ReadAsync(connection, transaction, userId, exact: true);
        if (before is null || await connection.ExecuteAsync(updateSql, param, transaction) == 0)
            return false;

        var after = await AppUserAuditRow.ReadAsync(connection, transaction, userId, exact: true);
        await audit.LogUpdateAsync(AppUserAuditRow.Table, before, after!, connection, transaction);
        await transaction.CommitAsync();
        return true;
    }
}
