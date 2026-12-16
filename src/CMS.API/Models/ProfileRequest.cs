using System.ComponentModel.DataAnnotations;

namespace CMS.API.Models;

/// <summary>
/// PUT /api/auth/profile. Only UserName: the user comes from the token, so a UserId or roles sent in the body are
/// not bound at all.
/// </summary>
public class ProfileRequest
{
    private string _userName = "";

    /// <summary>Trimmed on binding, so the checks below see the value that is saved.</summary>
    [Required(ErrorMessage = "使用者名稱為必填")]
    [StringLength(200, ErrorMessage = "使用者名稱不可超過 200 字")]
    public string UserName
    {
        get => _userName;
        set => _userName = value?.Trim() ?? "";
    }
}
