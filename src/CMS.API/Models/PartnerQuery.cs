namespace CMS.API.Models;

public class PartnerQuery
{
    /// <summary>Matches Name, AppKey, NameOnPartnerMenu, NameOnCourseDetailPage or ImageFilename (contains).</summary>
    public string? Keyword { get; set; }
}
