using System.Security.Cryptography;
using System.Text;
using CMS.API.Data;
using Dapper;

namespace CMS.API.Services;

/// <summary>The system default password is missing or unusable in SysConfig.</summary>
public class DefaultPasswordNotConfiguredException : Exception;

public interface IDefaultPasswordProvider
{
    /// <summary>SHA-256 (lowercase hex) of SysConfig 'appConfig'.defaultPassword.</summary>
    /// <exception cref="DefaultPasswordNotConfiguredException">Row, JSON or property missing.</exception>
    Task<string> GetDefaultPasswordHashAsync();

    /// <summary>Whether this is the default password now. False, with a logged warning, if none is configured.</summary>
    Task<bool> IsDefaultPasswordAsync(string password);
}

public class DefaultPasswordProvider(IDbConnectionFactory db, ILogger<DefaultPasswordProvider> logger)
    : IDefaultPasswordProvider
{
    public async Task<string> GetDefaultPasswordHashAsync()
    {
        return Hash(await ReadDefaultPasswordAsync() ?? throw new DefaultPasswordNotConfiguredException());
    }

    public async Task<bool> IsDefaultPasswordAsync(string password)
    {
        if (await ReadDefaultPasswordAsync() is { } defaultPassword)
            return password == defaultPassword;

        logger.LogWarning("SysConfig appConfig has no usable defaultPassword: nobody is asked to change the default password.");
        return false;
    }

    /// <summary>Whether a stored hash is that of the default password in <paramref name="configJson"/>; false if it has none.</summary>
    public static bool IsDefaultHash(string storedHash, string? configJson) =>
        ReadDefaultPassword(configJson) is { } defaultPassword &&
        Hash(defaultPassword).Equals(storedHash, StringComparison.OrdinalIgnoreCase);

    public static string Hash(string password) =>
        Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(password)));

    private async Task<string?> ReadDefaultPasswordAsync()
    {
        await using var connection = await db.OpenAsync();
        return ReadDefaultPassword(await connection.QuerySingleOrDefaultAsync<string>(
            "SELECT configValue FROM SysConfig WHERE configKey = N'appConfig'"));
    }

    private static string? ReadDefaultPassword(string? json) => AppConfig.ReadString(json, "defaultPassword");
}
