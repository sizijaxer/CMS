namespace CMS.API.Models;

public class Course : CourseListItem
{
    public string? OfficialTitle { get; set; }
    public string FriendlyUrl { get; set; } = "";
    public string? Material { get; set; }
    public string? Objective { get; set; }
    public string? Target { get; set; }
    public string? Prerequisites { get; set; }
    public string? Outline { get; set; }
    public string? TowardCertOrExam { get; set; }
    public string? Note { get; set; }
    public string? OtherInfo { get; set; }
    public List<CertificationLookup> Certifications { get; set; } = [];
    public List<JobCategoryLookup> JobCategories { get; set; } = [];

    /// <summary>Rows in CourseFAQ, CourseRelatedLink and HotCourse; any of them blocks deleting the course.</summary>
    public int FaqCount { get; set; }
    public int RelatedLinkCount { get; set; }
    public int HotCourseCount { get; set; }
}
