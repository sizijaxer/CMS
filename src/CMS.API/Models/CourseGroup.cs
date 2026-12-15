namespace CMS.API.Models;

public class CourseGroup
{
    public short Pkid { get; set; }
    public string Description { get; set; } = "";

    /// <summary>Number of courses in the group.</summary>
    public int CourseCount { get; set; }

    /// <summary>Number of PartnerCourseGroup rows that use the group.</summary>
    public int PartnerCourseGroupCount { get; set; }
}
