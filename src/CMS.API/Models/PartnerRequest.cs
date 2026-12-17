using System.ComponentModel.DataAnnotations;
using CMS.API.Data;

namespace CMS.API.Models;

public class PartnerRequest
{
    /// <summary>Ignored on create, where the database assigns it; identifies the partner on update.</summary>
    public short? Pkid { get; set; }

    [Required(ErrorMessage = "廠商名稱為必填")]
    [StringLength(50, ErrorMessage = "廠商名稱不可超過 50 字")]
    public string Name { get; set; } = "";

    [Required(ErrorMessage = "關鍵字為必填")]
    [VarcharLength(10, ErrorMessage = "關鍵字不可超過 10 位元組（中文字算 2 位元組），且只能使用繁體中文與英數字元")]
    public string AppKey { get; set; } = "";

    [Required(ErrorMessage = "選單顯示名稱為必填")]
    [StringLength(200, ErrorMessage = "選單顯示名稱不可超過 200 字")]
    public string NameOnPartnerMenu { get; set; } = "";

    [Required(ErrorMessage = "課程頁顯示名稱為必填")]
    [StringLength(50, ErrorMessage = "課程頁顯示名稱不可超過 50 字")]
    public string NameOnCourseDetailPage { get; set; } = "";

    [Required(ErrorMessage = "顯示順序為必填")]
    public int? DisplayOrder { get; set; }

    [VarcharLength(50, ErrorMessage = "圖片檔名不可超過 50 位元組（中文字算 2 位元組），且只能使用繁體中文與英數字元")]
    public string? ImageFilename { get; set; }
}
