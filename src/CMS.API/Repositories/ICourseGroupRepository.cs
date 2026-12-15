using CMS.API.Models;

namespace CMS.API.Repositories;

public enum CourseGroupDeleteResult
{
    Deleted,
    NotFound,

    /// <summary>The group still has courses or partner course groups, so nothing was deleted.</summary>
    InUse,
}

public interface ICourseGroupRepository
{
    Task<IEnumerable<CourseGroup>> QueryAsync(CourseGroupQuery query);
    Task<CourseGroup?> GetAsync(int pkid);

    /// <returns>The new group's pkid.</returns>
    Task<short> CreateAsync(CourseGroupRequest request);

    Task<bool> UpdateAsync(CourseGroupRequest request);

    /// <summary>
    /// Deletes a group that nothing uses. Course.CourseGroup_pkid is ON DELETE CASCADE, so the database
    /// would otherwise delete the group's courses along with it; the check and the delete are one statement.
    /// </summary>
    Task<CourseGroupDeleteResult> DeleteAsync(int pkid);
}
