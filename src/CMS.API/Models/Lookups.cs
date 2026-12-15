namespace CMS.API.Models;

public class AppRoleLookup
{
    public string RoleId { get; set; } = "";
    public string RoleName { get; set; } = "";
}

public class AppUserLookup
{
    public string UserId { get; set; } = "";
    public string UserName { get; set; } = "";
    public bool IsActive { get; set; }
}

public class PublishStatusLookup
{
    public byte Pkid { get; set; }
    public string Description { get; set; } = "";
}

public class PartnerLookup
{
    public short Pkid { get; set; }
    public string Name { get; set; } = "";
}

public class CourseGroupLookup
{
    public short Pkid { get; set; }
    public string Description { get; set; } = "";
}
