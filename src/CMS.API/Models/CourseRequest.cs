using System.ComponentModel.DataAnnotations;
using CMS.API.Data;

namespace CMS.API.Models;

public class CourseRequest : IValidatableObject
{
    /// <summary>Ignored on create, where the database assigns it; identifies the course on update.</summary>
    public int? Pkid { get; set; }

    [Required(ErrorMessage = "課程名稱為必填")]
    [StringLength(200, ErrorMessage = "課程名稱不可超過 200 字")]
    public string Title { get; set; } = "";

    [StringLength(300, ErrorMessage = "官方課程名稱不可超過 300 字")]
    public string? OfficialTitle { get; set; }

    [Required(ErrorMessage = "簡介代碼為必填")]
    [VarcharLength(50, ErrorMessage = "簡介代碼不可超過 50 位元組（中文字算 2 位元組），且只能使用繁體中文與英數字元")]
    public string CourseId { get; set; } = "";

    [Required(ErrorMessage = "科目代碼為必填")]
    [VarcharLength(50, ErrorMessage = "科目代碼不可超過 50 位元組（中文字算 2 位元組），且只能使用繁體中文與英數字元")]
    public string ProdCourseId { get; set; } = "";

    [Required(ErrorMessage = "友善網址為必填")]
    [StringLength(100, ErrorMessage = "友善網址不可超過 100 字")]
    public string FriendlyUrl { get; set; } = "";

    [Required(ErrorMessage = "顯示順序為必填")]
    public int? DisplayOrder { get; set; }

    [Required(ErrorMessage = "原廠為必填")]
    public short? PartnerPkid { get; set; }

    public short? CourseGroupPkid { get; set; }

    [Required(ErrorMessage = "上架狀態為必填")]
    public byte? PublishStatusPkid { get; set; }

    [Required(ErrorMessage = "上架日期為必填")]
    public DateOnly? ScheduleOn { get; set; }

    [Required(ErrorMessage = "下架日期為必填")]
    public DateOnly? ScheduleOff { get; set; }

    [Required(ErrorMessage = "時數為必填")]
    [Range(0, 32767, ErrorMessage = "時數須介於 0 到 32767")]
    public int? Hour { get; set; }

    [Required(ErrorMessage = "定價為必填")]
    [Range(typeof(decimal), "0", "999999999", ErrorMessage = "定價須介於 0 到 999999999")]
    public decimal? ListPrice { get; set; }

    [Required(ErrorMessage = "點數為必填")]
    [Range(typeof(decimal), "0", "99999999.9", ErrorMessage = "點數須介於 0 到 99999999.9")]
    public decimal? LearningCredit { get; set; }

    [Required(ErrorMessage = "允許重聽為必填")]
    public bool? CanRepeat { get; set; }

    [StringLength(500, ErrorMessage = "教材不可超過 500 字")]
    public string? Material { get; set; }

    [StringLength(4000, ErrorMessage = "課程目標不可超過 4000 字")]
    public string? Objective { get; set; }

    [StringLength(500, ErrorMessage = "適合對象不可超過 500 字")]
    public string? Target { get; set; }

    [StringLength(4000, ErrorMessage = "先備知識不可超過 4000 字")]
    public string? Prerequisites { get; set; }

    public string? Outline { get; set; }

    public string? TowardCertOrExam { get; set; }

    [StringLength(4000, ErrorMessage = "備註不可超過 4000 字")]
    public string? Note { get; set; }

    [StringLength(4000, ErrorMessage = "其他資訊不可超過 4000 字")]
    public string? OtherInfo { get; set; }

    public List<int> CertificationPkids { get; set; } = [];

    public List<short> JobCategoryPkids { get; set; } = [];

    public IEnumerable<ValidationResult> Validate(ValidationContext validationContext)
    {
        if (ListPrice is { } price && price != decimal.Truncate(price))
            yield return new("定價須為整數", [nameof(ListPrice)]);
        if (LearningCredit is { } credit && credit * 10 != decimal.Truncate(credit * 10))
            yield return new("點數最多一位小數", [nameof(LearningCredit)]);
        if (ScheduleOn is { } on && ScheduleOff is { } off && off < on)
            yield return new("下架日期不可早於上架日期", [nameof(ScheduleOff)]);
    }
}
