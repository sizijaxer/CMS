using CMS.API.Models;

namespace CMS.API.Repositories;

public interface IAppUserRepository
{
    Task<IEnumerable<AppUser>> QueryAsync(AppUserQuery query);
    Task<AppUser?> GetAsync(string userId);

    /// <summary>Creates the user with the default password. Throws DefaultPasswordNotConfiguredException.</summary>
    Task CreateAsync(AppUserRequest request);

    /// <summary>Never touches the password columns.</summary>
    Task<bool> UpdateAsync(AppUserRequest request);

    Task<bool> DeleteAsync(string userId);

    /// <summary>Sets the default password again. False when the user does not exist.</summary>
    Task<bool> ResetPasswordAsync(string userId);
}
