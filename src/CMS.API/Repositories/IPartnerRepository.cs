using CMS.API.Models;

namespace CMS.API.Repositories;

public interface IPartnerRepository
{
    Task<IEnumerable<Partner>> QueryAsync(PartnerQuery query);
    Task<Partner?> GetAsync(int pkid);

    /// <returns>The new partner's pkid.</returns>
    Task<short> CreateAsync(PartnerRequest request);

    Task<bool> UpdateAsync(PartnerRequest request);
    Task<bool> DeleteAsync(int pkid);
}
