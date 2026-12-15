namespace CMS.API.Models;

/// <summary>A user as the API returns it. PasswordHash is deliberately not a member.</summary>
public class AppUser
{
    public int Pkid { get; set; }
    public string UserId { get; set; } = "";
    public string UserName { get; set; } = "";
    public bool IsActive { get; set; }
    public DateTime? PasswordUpdatedTime { get; set; }

    /// <summary>Assigned roles, ordered by role name.</summary>
    public List<AppRoleLookup> Roles { get; set; } = [];
}
