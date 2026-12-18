using System.ComponentModel.DataAnnotations;

namespace CMS.API.Models;

/// <summary>Write DTO. There is no password member: the hash is set only by the API.</summary>
public class AppUserRequest : IValidatableObject
{
    /// <summary>Primary key. Identifies the user on update and cannot be changed.</summary>
    // '/', "." and ".." do not survive as a URL path segment (GET/DELETE /api/app-users/{id}).
    [Required(ErrorMessage = "使用者帳號為必填")]
    [StringLength(200, ErrorMessage = "使用者帳號不可超過 200 字")]
    [RegularExpression(@"^(?!\s*\.{1,2}\s*$)[^/]+$", ErrorMessage = "使用者帳號不可包含 /，也不可為 . 或 ..")]
    public string UserId { get; set; } = "";

    [Required(ErrorMessage = "使用者名稱為必填")]
    [StringLength(200, ErrorMessage = "使用者名稱不可超過 200 字")]
    public string UserName { get; set; } = "";

    [Required(ErrorMessage = "啟用狀態為必填")]
    public bool? IsActive { get; set; }

    /// <summary>Assigned roles (AppRole.RoleId). Replaces the existing assignments.</summary>
    public List<string> RoleIds { get; set; } = [];

    /// <summary>Model validation lets a JSON null entry through.</summary>
    public IEnumerable<ValidationResult> Validate(ValidationContext validationContext)
    {
        if (RoleIds.Any(roleId => roleId is null))
            yield return new ValidationResult("角色不可為 null", [nameof(RoleIds)]);
    }
}
