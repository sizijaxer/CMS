namespace CMS.API.Models;

/// <summary>The signed-in user's saved profile. Never carries PasswordHash.</summary>
public record ProfileResponse(string UserId, string UserName);
