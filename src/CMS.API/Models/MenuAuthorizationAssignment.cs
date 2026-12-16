using System.ComponentModel.DataAnnotations;

namespace CMS.API.Models;

/// <summary>One menu item one role sees (a row of AppRoleMenuItem).</summary>
public class MenuAuthorizationAssignment
{
    [Required(ErrorMessage = "角色代碼為必填")]
    public string RoleId { get; set; } = "";

    [Range(1, int.MaxValue, ErrorMessage = "選單項目為必填")]
    public int MenuItemPkid { get; set; }
}
