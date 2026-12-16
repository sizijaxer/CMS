namespace CMS.API.Models;

/// <summary>The signed-in user's sidebar.</summary>
/// <param name="IsAdmin">From the user's roles in the database, not the token.</param>
public record Menu(bool IsAdmin, IReadOnlyList<MenuGroup> Groups);

public record MenuGroup(int Pkid, string LabelZh, string LabelEn, IReadOnlyList<MenuItem> Items);

/// <param name="Icon">A PrimeIcons class name, such as pi-book.</param>
public record MenuItem(int Pkid, string LabelZh, string LabelEn, string Route, string Icon);
