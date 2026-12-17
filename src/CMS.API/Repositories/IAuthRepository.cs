namespace CMS.API.Repositories;

/// <summary>An active user to issue a token for. Holds no password hash.</summary>
public record AuthenticatedUser(
    string UserId, string UserName, IReadOnlyList<string> RoleIds, DateTime? PasswordUpdatedTime);

/// <summary>When the user's password was last set, and whether it is the system default password.</summary>
public record PasswordState(DateTime? UpdatedTime, bool IsDefault);

public interface IAuthRepository
{
    /// <summary>The user, if UserId matches exactly (case-sensitive), IsActive = 1 and the password's SHA-256 matches; otherwise null.</summary>
    Task<AuthenticatedUser?> AuthenticateAsync(string userId, string password);

    /// <summary>The active user with exactly this UserId, or null.</summary>
    Task<AuthenticatedUser?> GetUserAsync(string userId);

    /// <summary>The password state of the user with exactly this UserId, active or not; null if there is none.</summary>
    Task<PasswordState?> GetPasswordStateAsync(string userId);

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
