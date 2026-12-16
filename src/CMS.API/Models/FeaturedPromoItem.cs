namespace CMS.API.Models;

/// <summary>A promotion shown on the home page: one per date, training center and slot.</summary>
public class FeaturedPromoItem
{
    public int Pkid { get; set; }
    public DateOnly ScheduleOn { get; set; }
    public short TrainingCenterPkid { get; set; }
    public byte Slot { get; set; }
    public int PromotionPkid { get; set; }

    /// <summary>Promotion2.PromoCode of the promotion.</summary>
    public string PromoCode { get; set; } = "";

    public string Topic { get; set; } = "";
    public string Description { get; set; } = "";
}
