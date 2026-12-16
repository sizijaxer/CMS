using System.Text;
using CMS.API.Data;
using Dapper;
using Microsoft.IdentityModel.Tokens;

namespace CMS.API.Services;

/// <summary>SysConfig 'appConfig'.symmetricSecurityKey is missing, or too short for HS256 (under 32 bytes).</summary>
public class SigningKeyNotConfiguredException : Exception;

public interface ISigningKeySource
{
    /// <summary>The HS256 key from SysConfig 'appConfig'.symmetricSecurityKey, read now; null if missing or under 32 bytes.</summary>
    Task<SymmetricSecurityKey?> ReadKeyAsync();
}

public class SigningKeySource(IDbConnectionFactory db) : ISigningKeySource
{
    public async Task<SymmetricSecurityKey?> ReadKeyAsync()
    {
        await using var connection = await db.OpenAsync();
        var json = await connection.QuerySingleOrDefaultAsync<string>(
            "SELECT configValue FROM SysConfig WHERE configKey = N'appConfig'");

        var secret = AppConfig.ReadString(json, "symmetricSecurityKey");
        return secret is not null && Encoding.UTF8.GetByteCount(secret) >= 32
            ? new SymmetricSecurityKey(Encoding.UTF8.GetBytes(secret))
            : null;
    }
}
