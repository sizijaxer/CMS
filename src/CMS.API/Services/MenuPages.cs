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
}
