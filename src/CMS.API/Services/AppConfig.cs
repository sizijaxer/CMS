using System.Text.Json;

namespace CMS.API.Services;

/// <summary>Reads the JSON stored in SysConfig where configKey = 'appConfig'.</summary>
public static class AppConfig
{
    /// <summary>A non-empty string property (name matched case-insensitively), or null if the JSON, the property or its value is unusable.</summary>
    public static string? ReadString(string? json, string name)
    {
        if (string.IsNullOrWhiteSpace(json))
            return null;

        try
        {
            using var document = JsonDocument.Parse(json);
            if (document.RootElement.ValueKind != JsonValueKind.Object)
                return null;

            foreach (var property in document.RootElement.EnumerateObject())
            {
                if (property.Name.Equals(name, StringComparison.OrdinalIgnoreCase))
                    return property.Value.ValueKind == JsonValueKind.String && !string.IsNullOrEmpty(property.Value.GetString())
                        ? property.Value.GetString()
                        : null;
            }
        }
        catch (JsonException)
        {
            // The content is never put in a message.
        }

        return null;
    }
}
