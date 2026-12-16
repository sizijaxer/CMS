namespace CMS.API.Models;

/// <summary>Login result. Never carries PasswordHash.</summary>
public record UserProfile(string UserId, string UserName, string AccessToken);
