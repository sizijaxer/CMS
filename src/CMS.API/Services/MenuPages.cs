namespace CMS.API.Services;

/// <param name="Route">The page's Angular route. Its sub-pages (view, add, edit) belong to it.</param>
/// <param name="AdminOnly">Its API needs the Admin role, so no other role can be given the page.</param>
public record MenuPage(string Route, bool AdminOnly = false);

/// <summary>Every page a menu item can open. Add a new feature's list page here; MenuItem.Route holds one of these.</summary>
public static class MenuPages
{
    public static readonly IReadOnlyList<MenuPage> All =
    [
        new("/app-roles", AdminOnly: true),
        new("/app-users", AdminOnly: true),
        new("/menus", AdminOnly: true),
        new("/menu-authorizations", AdminOnly: true),
        new("/publish-statuses"),
        new("/partners"),
        new("/course-groups"),
        new("/courses"),
        new("/featured-promo-items"),
    ];

    private static readonly string[] Protected = ["/menus", "/menu-authorizations"];

    /// <summary>The menu pages themselves: without their items an Admin would lose the way back to them.</summary>
    public static bool IsProtected(string route) => Protected.Contains(route, StringComparer.OrdinalIgnoreCase);

    /// <summary>The routes a role other than Admin can be given.</summary>
    public static readonly IReadOnlyList<string> Assignable =
        All.Where(p => !p.AdminOnly).Select(p => p.Route).ToList();

    /// <summary>A route that is not in the list opens for no other role either.</summary>
    public static bool IsAdminOnly(string route) => !Assignable.Contains(route, StringComparer.OrdinalIgnoreCase);
}
