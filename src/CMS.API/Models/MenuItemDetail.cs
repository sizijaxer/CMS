namespace CMS.API.Models;

/// <summary>One item in the menu editor. <see cref="MenuItem"/> is the one in a user's sidebar.</summary>
public record MenuItemDetail(
    int Pkid, int MenuGroupPkid, string LabelZh, string LabelEn, string Route, string Icon, int DisplayOrder);
