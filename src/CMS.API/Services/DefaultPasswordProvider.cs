using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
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
}

public class DefaultPasswordProvider(IDbConnectionFactory db) : IDefaultPasswordProvider
{
    public async Task<string> GetDefaultPasswordHashAsync()
    {
        await using var connection = await db.OpenAsync();
        var json = await connection.QuerySingleOrDefaultAsync<string>(
            "SELECT configValue FROM SysConfig WHERE configKey = N'appConfig'");

        return Hash(ReadDefaultPassword(json));
    }

    public static string Hash(string password) =>
        Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(password)));

    private static string ReadDefaultPassword(string? json)
    {
        if (string.IsNullOrWhiteSpace(json))
            throw new DefaultPasswordNotConfiguredException();

        try
        {
            using var document = JsonDocument.Parse(json);
            if (document.RootElement.ValueKind == JsonValueKind.Object)
            {
                foreach (var property in document.RootElement.EnumerateObject())
                {
                    if (property.NameEquals("defaultPassword") ||
                        property.Name.Equals("defaultPassword", StringComparison.OrdinalIgnoreCase))
                    {
                        if (property.Value.ValueKind == JsonValueKind.String &&
                            !string.IsNullOrEmpty(property.Value.GetString()))
                            return property.Value.GetString()!;
                        break;
                    }
                }
            }
        }
        catch (JsonException)
        {
            // Falls through to the exception below; the content is never put in a message.
        }

        throw new DefaultPasswordNotConfiguredException();
    }
}
