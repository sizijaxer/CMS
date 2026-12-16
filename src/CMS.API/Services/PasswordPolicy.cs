namespace CMS.API.Services;

/// <summary>
/// New-password rule: at least 8 characters, and at least 3 of 4 classes: A–Z, a–z, 0–9, and ASCII symbols
/// (printable punctuation such as !@#$). Other characters (a space, Chinese) count toward the length only.
/// The Angular form uses the same rule (core/utils/password.util.ts).
/// </summary>
public static class PasswordPolicy
{
    public const int MinLength = 8;

    public const string Message =
        "密碼長度至少需 8 碼，且內容須至少包含四種字元的其中三種：大寫英文／小寫英文／數字／符號" +
        " (Password must be at least 8 characters and contain at least 3 of the 4 classes: uppercase / lowercase / digit / symbol.)";

    public static bool IsComplex(string password)
    {
        if (password.Length < MinLength)
            return false;

        var classes = (password.Any(char.IsAsciiLetterUpper) ? 1 : 0)
            + (password.Any(char.IsAsciiLetterLower) ? 1 : 0)
            + (password.Any(char.IsAsciiDigit) ? 1 : 0)
            + (password.Any(IsSymbol) ? 1 : 0);
        return classes >= 3;
    }

    /// <summary>Printable ASCII (from ! to ~) other than letters and digits.</summary>
    private static bool IsSymbol(char c) => c is >= '!' and <= '~' && !char.IsAsciiLetterOrDigit(c);
}
