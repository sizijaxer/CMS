using System.ComponentModel.DataAnnotations;

namespace CMS.API.Models;

public class CourseGroupRequest
{
    /// <summary>Ignored on create, where the database assigns it; identifies the group on update.</summary>
    public short? Pkid { get; set; }

    [Required(ErrorMessage = "群組名稱為必填")]
    [StringLength(100, ErrorMessage = "群組名稱不可超過 100 字")]
    public string Description { get; set; } = "";
}
