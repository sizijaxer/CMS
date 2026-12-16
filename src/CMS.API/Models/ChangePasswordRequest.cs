using System.ComponentModel.DataAnnotations;

namespace CMS.API.Models;

/// <summary>POST /api/auth/change-password. Plain passwords in, nothing back: no hash crosses the API.</summary>
public class ChangePasswordRequest
{
    [Required(ErrorMessage = "目前密碼為必填")]
    public string CurrentPassword { get; set; } = "";

    [Required(ErrorMessage = "新密碼為必填")]
    public string NewPassword { get; set; } = "";

    [Required(ErrorMessage = "確認新密碼為必填")]
    public string ConfirmPassword { get; set; } = "";
}
