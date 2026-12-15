namespace CMS.API.Models;

public class AppUserQuery
{
    /// <summary>Matches UserId or UserName (contains).</summary>
    public string? Keyword { get; set; }

    public bool? IsActive { get; set; }

    /// <summary>Only users that have this role.</summary>
    public string? RoleId { get; set; }
}
