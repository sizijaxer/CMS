using System.ComponentModel.DataAnnotations;

namespace CMS.API.Models;

public class LoginRequest
{
    [Required(ErrorMessage = "使用者帳號為必填")]
    public string UserId { get; set; } = "";

    [Required(ErrorMessage = "密碼為必填")]
    public string Password { get; set; } = "";
}
