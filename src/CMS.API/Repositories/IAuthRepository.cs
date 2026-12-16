namespace CMS.API.Repositories;

/// <summary>An active user whose UserId and password both match. Holds no password hash.</summary>
public record AuthenticatedUser(string UserId, string UserName, IReadOnlyList<string> RoleIds);

public interface IAuthRepository
{
    /// <summary>The user, if UserId matches exactly (case-sensitive), IsActive = 1 and the password's SHA-256 matches; otherwise null.</summary>
    Task<AuthenticatedUser?> AuthenticateAsync(string userId, string password);
}
