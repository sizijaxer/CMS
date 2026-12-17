using System.ComponentModel.DataAnnotations;

namespace CMS.API.Models;

/// <summary>What the edit form changes.</summary>
public abstract class FeaturedPromoItemContent
{
    [Required(ErrorMessage = "PromoCode 為必填")]
    public int? PromotionPkid { get; set; }

    [Required(ErrorMessage = "主題為必填")]
    [StringLength(100, ErrorMessage = "主題不可超過 100 字")]
    public string Topic { get; set; } = "";

    [Required(ErrorMessage = "說明為必填")]
    [StringLength(300, ErrorMessage = "說明不可超過 300 字")]
    public string Description { get; set; } = "";
}

public class FeaturedPromoItemCreateRequest : FeaturedPromoItemContent
{
    [Required(ErrorMessage = "上稿日期為必填")]
    public DateOnly? ScheduleOn { get; set; }

    [Required(ErrorMessage = "訓練中心為必填")]
    public short? TrainingCenterPkid { get; set; }

    [Required(ErrorMessage = "版位為必填")]
    [Range(1, 3, ErrorMessage = "版位必須是 1 到 3")]
    public byte? Slot { get; set; }
}

/// <summary>The date and center are fixed after creation; the slot changes only through the slot endpoint.</summary>
public class FeaturedPromoItemUpdateRequest : FeaturedPromoItemContent
{
    public int? Pkid { get; set; }
}

public class FeaturedPromoItemSlotRequest
{
    [Required(ErrorMessage = "版位為必填")]
    [Range(1, 3, ErrorMessage = "版位必須是 1 到 3")]
    public byte? Slot { get; set; }
}
