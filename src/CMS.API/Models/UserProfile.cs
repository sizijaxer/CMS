namespace CMS.API.Models;

/// <summary>
/// Login and change-password result. Never carries PasswordHash. While <paramref name="MustChangePassword"/> is true
/// (the system default password), the token is good for nothing but changing the password.
/// </summary>
public record UserProfile(string UserId, string UserName, string AccessToken, bool MustChangePassword);
