namespace CMS.API.Repositories;

/// <summary>An active user whose UserId and password both match. Holds no password hash.</summary>
public record AuthenticatedUser(string UserId, string UserName, IReadOnlyList<string> RoleIds);

public interface IAuthRepository
{
    /// <summary>The user, if UserId matches exactly (case-sensitive), IsActive = 1 and the password's SHA-256 matches; otherwise null.</summary>
    Task<AuthenticatedUser?> AuthenticateAsync(string userId, string password);

    /// <summary>Sets UserName of an active user. False if the user does not exist or is inactive. Touches no other column.</summary>
    Task<bool> UpdateUserNameAsync(string userId, string userName);

    /// <summary>The SHA-256 PasswordHash of an active user, or null if the user does not exist or is inactive.</summary>
    Task<string?> GetPasswordHashAsync(string userId);

    /// <summary>
    /// Sets PasswordHash and PasswordUpdatedTime = now, only while the stored hash is still <paramref name="expectedHash"/>
    /// (so a change made in between is not overwritten). False if nothing was updated.
    /// </summary>
    Task<bool> SetPasswordHashAsync(string userId, string expectedHash, string newHash);
}
