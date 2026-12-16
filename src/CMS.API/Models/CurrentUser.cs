namespace CMS.API.Models;

/// <summary>The caller, as the access token describes it.</summary>
public record CurrentUser(string UserId, string UserName, IReadOnlyList<string> RoleIds);
