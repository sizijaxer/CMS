using CMS.API.Models;

namespace CMS.API.Repositories;

public interface IAppRoleRepository
{
    Task<IEnumerable<AppRole>> QueryAsync(AppRoleQuery query);
    Task<AppRole?> GetAsync(string roleId);
    Task CreateAsync(AppRoleRequest request);
    Task<bool> UpdateAsync(AppRoleRequest request);
    Task<bool> DeleteAsync(string roleId);
}
