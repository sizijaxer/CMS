using Microsoft.Data.SqlClient;

namespace CMS.API.Data;

public static class SqlHelper
{
    /// <summary>Builds a "contains" LIKE pattern with the user's wildcards escaped; null when blank.</summary>
    public static string? ToLikePattern(string? keyword) =>
        string.IsNullOrWhiteSpace(keyword)
            ? null
            : $"%{keyword.Trim().Replace("[", "[[]").Replace("%", "[%]").Replace("_", "[_]")}%";

    public static bool IsDuplicateKey(this SqlException ex) => ex.Number is 2627 or 2601;

    public static bool IsForeignKeyViolation(this SqlException ex) => ex.Number == 547;
}
