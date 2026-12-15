using System.ComponentModel.DataAnnotations;

namespace CMS.API.Models;

public class PublishStatusRequest
{
    /// <summary>Primary key, chosen by the user. Identifies the status on update and cannot be changed.</summary>
    // int rather than byte, so an out-of-range value gets this message instead of a JSON error.
    [Required(ErrorMessage = "主代碼為必填")]
    [Range(0, 255, ErrorMessage = "主代碼必須介於 0 到 255")]
    public int? Pkid { get; set; }

    [Required(ErrorMessage = "狀態說明為必填")]
    [StringLength(50, ErrorMessage = "狀態說明不可超過 50 字")]
    public string Description { get; set; } = "";

    public bool IsDraft { get; set; }
    public bool IsPublished { get; set; }
    public bool IsDiscontinued { get; set; }
}
