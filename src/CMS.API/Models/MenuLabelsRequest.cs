using System.ComponentModel.DataAnnotations;

namespace CMS.API.Models;

/// <summary>
/// What a menu group and a menu item have in common. The labels are trimmed as they are read, so the length rule counts
/// what is saved.
/// </summary>
public abstract class MenuLabelsRequest
{
    private string _labelZh = "";
    private string _labelEn = "";

    /// <summary>Identifies the row on update; ignored on create.</summary>
    public int? Pkid { get; set; }

    [Required(ErrorMessage = "繁中名稱為必填")]
    [StringLength(100, ErrorMessage = "繁中名稱不可超過 100 字")]
    public string LabelZh { get => _labelZh; set => _labelZh = value?.Trim() ?? ""; }

    [Required(ErrorMessage = "英文名稱為必填")]
    [StringLength(100, ErrorMessage = "英文名稱不可超過 100 字")]
    public string LabelEn { get => _labelEn; set => _labelEn = value?.Trim() ?? ""; }
}
