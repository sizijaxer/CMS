using System.ComponentModel.DataAnnotations;

namespace CMS.API.Models;

public class AppRoleRequest : IValidatableObject
{
    /// <summary>Primary key. Identifies the role on update and cannot be changed.</summary>
    // '/', "." and ".." do not survive as a URL path segment (GET/DELETE /api/app-roles/{id}).
    [Required(ErrorMessage = "角色代碼為必填")]
    [StringLength(200, ErrorMessage = "角色代碼不可超過 200 字")]
    [RegularExpression(@"^(?!\s*\.{1,2}\s*$)[^/]+$", ErrorMessage = "角色代碼不可包含 /，也不可為 . 或 ..")]
    public string RoleId { get; set; } = "";

    [Required(ErrorMessage = "角色名稱為必填")]
    [StringLength(200, ErrorMessage = "角色名稱不可超過 200 字")]
    public string RoleName { get; set; } = "";

    [Required(ErrorMessage = "權限等級為必填")]
    public int? PermissionLevel { get; set; }

    [StringLength(400, ErrorMessage = "描述不可超過 400 字")]
    public string? Description { get; set; }

    /// <summary>Assigned users (AppUser.UserId). Replaces the existing assignments.</summary>
    public List<string> UserIds { get; set; } = [];

    /// <summary>Model validation lets a JSON null entry through.</summary>
    public IEnumerable<ValidationResult> Validate(ValidationContext validationContext)
    {
        if (UserIds.Any(userId => userId is null))
            yield return new ValidationResult("使用者不可為 null", [nameof(UserIds)]);
    }
}
