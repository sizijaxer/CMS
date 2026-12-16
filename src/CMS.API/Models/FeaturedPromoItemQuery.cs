using System.ComponentModel.DataAnnotations;

namespace CMS.API.Models;

/// <summary>One week of one training center. Both are required: the table holds years of rows.</summary>
public class FeaturedPromoItemQuery
{
    [Required(ErrorMessage = "訓練中心為必填")]
    public short? TrainingCenterPkid { get; set; }

    /// <summary>Any date in the week; the week runs from Monday to Sunday.</summary>
    [Required(ErrorMessage = "週次日期為必填")]
    public DateOnly? WeekOf { get; set; }
}
