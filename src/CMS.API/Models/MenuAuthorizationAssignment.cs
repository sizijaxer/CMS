using System.ComponentModel.DataAnnotations;

namespace CMS.API.Models;

/// <summary>One menu item one role sees (a row of AppRoleMenuItem).</summary>
public class MenuAuthorizationAssignment
{
    [Required(ErrorMessage = "角色代碼為必填")]
    public string RoleId { get; set; } = "";

    public int MenuItemPkid { get; set; }
}
