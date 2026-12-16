using CMS.API.Models;

namespace CMS.API.Repositories;

public interface IFeaturedPromoItemRepository
{
    /// <summary>The items of one center in the Monday-to-Sunday week, by date and slot.</summary>
    Task<IEnumerable<FeaturedPromoItem>> QueryAsync(FeaturedPromoItemQuery query);

    Task<FeaturedPromoItem?> GetAsync(int id);
    Task<int> CreateAsync(FeaturedPromoItemCreateRequest request);
    Task<bool> UpdateAsync(FeaturedPromoItemUpdateRequest request);

    /// <summary>Moves the item to a slot of the same day and center, swapping with the item already there.</summary>
    Task<bool> MoveAsync(int id, byte slot);

    Task<bool> DeleteAsync(int id);
}
