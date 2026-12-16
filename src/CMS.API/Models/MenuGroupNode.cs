namespace CMS.API.Models;

/// <summary>A group in the menu editor, with all its items. <see cref="MenuGroup"/> is the one in a user's sidebar.</summary>
public record MenuGroupNode(
    int Pkid, string LabelZh, string LabelEn, int DisplayOrder, IReadOnlyList<MenuGroupItem> Items);

/// <param name="Icon">A PrimeIcons class name, such as pi-book.</param>
public record MenuGroupItem(int Pkid, string LabelZh, string LabelEn, string Route, string Icon, int DisplayOrder);
