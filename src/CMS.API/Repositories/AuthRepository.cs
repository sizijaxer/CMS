using System.Security.Cryptography;
using System.Text;
using CMS.API.Data;
using CMS.API.Services;
using Dapper;

namespace CMS.API.Repositories;

public class AuthRepository(IDbConnectionFactory db) : IAuthRepository
{
    private sealed record Candidate(string UserId, string UserName, bool IsActive, string PasswordHash);

    public async Task<AuthenticatedUser?> AuthenticateAsync(string userId, string password)
    {
        await using var connection = await db.OpenAsync();
        var candidate = await connection.QuerySingleOrDefaultAsync<Candidate>(
            "SELECT UserId, UserName, IsActive, PasswordHash FROM AppUser WHERE UserId = @userId",
            new { userId });

        // The column collation is case-insensitive and '=' ignores trailing spaces; "exact" means ordinal here.
        // The hash is computed even for an unknown user, so the response time does not reveal which check failed.
        var hash = Encoding.UTF8.GetBytes(DefaultPasswordProvider.Hash(password));
        var stored = Encoding.UTF8.GetBytes(candidate?.PasswordHash.ToLowerInvariant() ?? "");
        var passwordMatches = CryptographicOperations.FixedTimeEquals(hash, stored);

        if (candidate is null || !candidate.IsActive || !passwordMatches ||
            !string.Equals(candidate.UserId, userId, StringComparison.Ordinal))
            return null;

        var roleIds = (await connection.QueryAsync<string>(
            "SELECT RoleId FROM AppUserRole WHERE UserId = @userId ORDER BY RoleId",
            new { userId = candidate.UserId })).AsList();

        return new AuthenticatedUser(candidate.UserId, candidate.UserName, roleIds);
    }

    public async Task<bool> UpdateUserNameAsync(string userId, string userName)
    {
        await using var connection = await db.OpenAsync();
        // COLLATE: the column ignores case, but the token's UserId names exactly one user.
        return await connection.ExecuteAsync("""
            UPDATE AppUser SET UserName = @userName
            WHERE UserId = @userId COLLATE Latin1_General_100_BIN2 AND IsActive = 1
            """, new { userId, userName }) > 0;
    }

    public async Task<string?> GetPasswordHashAsync(string userId)
    {
        await using var connection = await db.OpenAsync();
        return await connection.QuerySingleOrDefaultAsync<string>("""
            SELECT PasswordHash FROM AppUser
            WHERE UserId = @userId COLLATE Latin1_General_100_BIN2 AND IsActive = 1
            """, new { userId });
    }

    public async Task<bool> SetPasswordHashAsync(string userId, string expectedHash, string newHash)
    {
        await using var connection = await db.OpenAsync();
        return await connection.ExecuteAsync("""
            UPDATE AppUser SET PasswordHash = @newHash, PasswordUpdatedTime = GETDATE()
            WHERE UserId = @userId COLLATE Latin1_General_100_BIN2 AND IsActive = 1
              AND PasswordHash = @expectedHash COLLATE Latin1_General_100_BIN2
            """, new { userId, expectedHash, newHash }) > 0;
    }
}
