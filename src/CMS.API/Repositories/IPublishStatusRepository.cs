using CMS.API.Models;

namespace CMS.API.Repositories;

public interface IPublishStatusRepository
{
    Task<IEnumerable<PublishStatus>> QueryAsync(PublishStatusQuery query);
    Task<PublishStatus?> GetAsync(int pkid);
    Task CreateAsync(PublishStatusRequest request);
    Task<bool> UpdateAsync(PublishStatusRequest request);
    Task<bool> DeleteAsync(int pkid);
}
