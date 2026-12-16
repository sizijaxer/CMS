namespace CMS.API.Models;

/// <summary>Which role sees which menu item: the authorization page's whole grid.</summary>
/// <param name="Groups">In menu order. A group without items has no row in the grid, so it is left out.</param>
public record MenuAuthorization(
    IReadOnlyList<MenuAuthorizationRole> Roles,
    IReadOnlyList<MenuAuthorizationGroup> Groups,
    IReadOnlyList<MenuAuthorizationAssignment> Assignments);

/// <param name="IsAdmin">Sees every item by rule: it has no assignments and cannot be given any.</param>
public record MenuAuthorizationRole(string RoleId, string RoleName, bool IsAdmin);

public record MenuAuthorizationGroup(
    int Pkid, string LabelZh, string LabelEn, IReadOnlyList<MenuAuthorizationItem> Items);

/// <param name="AdminOnly">The page needs the Admin role, so the item cannot be assigned.</param>
public record MenuAuthorizationItem(int Pkid, string LabelZh, string LabelEn, string Route, bool AdminOnly);
