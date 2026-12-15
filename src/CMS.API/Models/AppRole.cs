namespace CMS.API.Models;

public class AppRole
{
    public int Pkid { get; set; }
    public string RoleId { get; set; } = "";
    public string RoleName { get; set; } = "";
    public int PermissionLevel { get; set; }
    public string? Description { get; set; }

    /// <summary>Number of users assigned to the role.</summary>
    public int UserCount { get; set; }

    /// <summary>Assigned users. Populated only when a single role is read.</summary>
    public List<AppUserLookup> Users { get; set; } = [];
}
