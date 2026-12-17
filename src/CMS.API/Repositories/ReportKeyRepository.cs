using System.Data.Common;
using System.Security.Cryptography;
using System.Text;
using CMS.API.Data;
using CMS.API.Models;
using CMS.API.Services;
using Dapper;

namespace CMS.API.Repositories;

/// <summary>The owner of a report key, as the key's authentication sees them.</summary>
public record ReportKeyOwner(string UserId, string UserName, bool IsActive);

public interface IReportKeyRepository
{
    /// <summary>The key status of an active user; null if the user does not exist or is inactive.</summary>
    Task<ReportKeyStatus?> GetStatusAsync(string userId);

    /// <summary>
    /// Creates a key for an active user, replacing any existing one at once. Null if the user does not exist or is
    /// inactive. The returned key is not stored, only its hash.
    /// </summary>
    Task<CreatedReportKey?> CreateAsync(string userId);

    /// <summary>Deletes the key of an active user, if any. False if the user does not exist or is inactive.</summary>
    Task<bool> RevokeAsync(string userId);

    /// <summary>The owner of <paramref name="key"/>, or null if no stored key matches.</summary>
    Task<ReportKeyOwner?> FindOwnerAsync(string key);

    /// <summary>Sets LastUsedTime, at most once per day, so a key used all day writes one audit row.</summary>
    Task RecordUseAsync(string userId);
}

public class ReportKeyRepository(IDbConnectionFactory db, IRowAuditWriter audit, TimeProvider time)
    : IReportKeyRepository
{
    public const string Table = "AppUserReportKey";
    public const string Prefix = "cmsrk_";

    /// <summary>The AppUserReportKey columns, in table order, for RowAudit.</summary>
    private sealed class AuditRow
    {
        public int Pkid { get; set; }
        public string UserId { get; set; } = "";
        public string KeyHash { get; set; } = "";
        public DateTime CreatedTime { get; set; }
        public DateTime? LastUsedTime { get; set; }
    }

    private static Task<AuditRow?> ReadAuditRowAsync(DbConnection connection, DbTransaction transaction, string userId) =>
        AuditSnapshot.ReadAsync<AuditRow>(connection, transaction, Table, "UserId = @userId", new { userId });

    /// <summary>Hex SHA-256 of the key. The key is 32 random bytes, so a slow password hash adds nothing.</summary>
    public static string Hash(string key) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(key))).ToLowerInvariant();

    /// <summary>
    /// Local time from the API's clock, as RowAudit uses: never GETDATE(), so the once-a-day check and the stored times
    /// agree even when the database server keeps another time zone.
    /// </summary>
    private DateTime Now() => time.GetLocalNow().DateTime;

    private static string NewKey() =>
        Prefix + Convert.ToBase64String(RandomNumberGenerator.GetBytes(32)).TrimEnd('=').Replace('+', '-').Replace('/', '_');

    private static Task<bool> IsActiveAsync(DbConnection connection, DbTransaction? transaction, string userId) =>
        connection.ExecuteScalarAsync<bool>(
            "SELECT CAST(COUNT(*) AS bit) FROM AppUser WHERE UserId = @userId AND IsActive = 1", new { userId }, transaction);

    public async Task<ReportKeyStatus?> GetStatusAsync(string userId)
    {
        await using var connection = await db.OpenAsync();
        if (!await IsActiveAsync(connection, null, userId))
            return null;

        var row = await connection.QuerySingleOrDefaultAsync<(DateTime CreatedTime, DateTime? LastUsedTime)?>(
            "SELECT CreatedTime, LastUsedTime FROM AppUserReportKey WHERE UserId = @userId", new { userId });
        return row is { } r ? new ReportKeyStatus(true, r.CreatedTime, r.LastUsedTime) : new ReportKeyStatus(false, null, null);
    }

    public async Task<CreatedReportKey?> CreateAsync(string userId)
    {
        await using var connection = await db.OpenAsync();
        await using var transaction = await connection.BeginTransactionAsync();
        if (!await IsActiveAsync(connection, transaction, userId))
            return null;

        var key = NewKey();
        var before = await ReadAuditRowAsync(connection, transaction, userId);
        if (before is null)
        {
            await connection.ExecuteAsync("""
                INSERT INTO AppUserReportKey (UserId, KeyHash, CreatedTime, LastUsedTime)
                VALUES (@userId, @hash, @now, NULL)
                """, new { userId, hash = Hash(key), now = Now() }, transaction);
            await audit.LogInsertAsync(Table, (await ReadAuditRowAsync(connection, transaction, userId))!, connection, transaction);
        }
        else
        {
            await connection.ExecuteAsync("""
                UPDATE AppUserReportKey SET KeyHash = @hash, CreatedTime = @now, LastUsedTime = NULL
                WHERE UserId = @userId
                """, new { userId, hash = Hash(key), now = Now() }, transaction);
            await audit.LogUpdateAsync(
                Table, before, (await ReadAuditRowAsync(connection, transaction, userId))!, connection, transaction);
        }

        var created = await connection.ExecuteScalarAsync<DateTime>(
            "SELECT CreatedTime FROM AppUserReportKey WHERE UserId = @userId", new { userId }, transaction);
        await transaction.CommitAsync();
        return new CreatedReportKey(key, created);
    }

    public async Task<bool> RevokeAsync(string userId)
    {
        await using var connection = await db.OpenAsync();
        await using var transaction = await connection.BeginTransactionAsync();
        if (!await IsActiveAsync(connection, transaction, userId))
            return false;

        await DeleteForUserAsync(connection, transaction, audit, userId);
        await transaction.CommitAsync();
        return true;
    }

    /// <summary>Deletes the user's key, if any, inside the caller's transaction, as deleting the user does.</summary>
    public static async Task DeleteForUserAsync(
        DbConnection connection, DbTransaction transaction, IRowAuditWriter audit, string userId)
    {
        var row = await ReadAuditRowAsync(connection, transaction, userId);
        if (row is null)
            return;

        await connection.ExecuteAsync("DELETE FROM AppUserReportKey WHERE pkid = @Pkid", new { row.Pkid }, transaction);
        await audit.LogDeleteAsync(Table, row, connection, transaction);
    }

    public async Task<ReportKeyOwner?> FindOwnerAsync(string key)
    {
        await using var connection = await db.OpenAsync();
        return await connection.QuerySingleOrDefaultAsync<ReportKeyOwner>("""
            SELECT u.UserId, u.UserName, u.IsActive
            FROM AppUserReportKey k
            JOIN AppUser u ON u.UserId = k.UserId
            WHERE k.KeyHash = @hash
            """, new { hash = Hash(key) });
    }

    public async Task RecordUseAsync(string userId)
    {
        await using var connection = await db.OpenAsync();
        await using var transaction = await connection.BeginTransactionAsync();
        var before = await ReadAuditRowAsync(connection, transaction, userId);
        var now = Now();
        if (before is null || before.LastUsedTime?.Date == now.Date)
            return;

        await connection.ExecuteAsync(
            "UPDATE AppUserReportKey SET LastUsedTime = @now WHERE pkid = @Pkid", new { before.Pkid, now }, transaction);
        await audit.LogUpdateAsync(
            Table, before, (await ReadAuditRowAsync(connection, transaction, userId))!, connection, transaction);
        await transaction.CommitAsync();
    }
}
