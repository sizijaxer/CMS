namespace CMS.API.Models;

/// <summary>A course as the list shows it: no long text and no many-to-many lists.</summary>
public class CourseListItem
{
    public int Pkid { get; set; }
    public int DisplayOrder { get; set; }
    public string CourseId { get; set; } = "";
    public string ProdCourseId { get; set; } = "";
    public string Title { get; set; } = "";
    public PartnerLookup Partner { get; set; } = new();
    public CourseGroupLookup? CourseGroup { get; set; }
    public PublishStatusLookup PublishStatus { get; set; } = new();
    public DateOnly ScheduleOn { get; set; }
    public DateOnly ScheduleOff { get; set; }
    public short Hour { get; set; }
    public decimal ListPrice { get; set; }
    public decimal LearningCredit { get; set; }
    public bool CanRepeat { get; set; }
}
