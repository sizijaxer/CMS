using CMS.API.Models;

namespace CMS.API.Repositories;

public enum CourseUpdateResult
{
    Updated,
    NotFound,

    /// <summary>The request's CourseId differs from the stored one; nothing was changed.</summary>
    CourseIdChanged,
}

public interface ICourseRepository
{
    Task<IEnumerable<CourseListItem>> QueryAsync(CourseQuery query);
    Task<Course?> GetAsync(int pkid);

    /// <returns>The new course's pkid.</returns>
    Task<int> CreateAsync(CourseRequest request);

    /// <summary>Saves the course and replaces its certification and job category links in one transaction.</summary>
    Task<CourseUpdateResult> UpdateAsync(CourseRequest request);

    /// <summary>
    /// Deletes the course; its CourseInCertification and CourseJobCategories rows go with it (cascade).
    /// Throws a foreign key SqlException when FAQ, related-link or hot-course rows exist.
    /// </summary>
    Task<bool> DeleteAsync(int pkid);
}
