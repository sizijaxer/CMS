using System.ComponentModel.DataAnnotations;
using CMS.API.Services;

namespace CMS.API.Models;

public class MenuItemRequest : MenuLabelsRequest, IValidatableObject
{
    private string _route = "";
    private string _icon = "";

    [Required(ErrorMessage = "群組為必填")]
    public int? MenuGroupPkid { get; set; }

    /// <summary>One of <see cref="MenuPages"/>.</summary>
    [Required(ErrorMessage = "頁面為必填")]
    public string Route { get => _route; set => _route = value ?? ""; }

    /// <summary>
    /// A PrimeIcons class name. Only its form is checked: the list of icons belongs to the frontend's package.
    /// </summary>
    [Required(ErrorMessage = "圖示為必填")]
    [RegularExpression("(?=.{1,50}$)pi(-[a-z0-9]+)+", ErrorMessage = "圖示必須是 PrimeIcons 名稱，例如 pi-book")]
    public string Icon { get => _icon; set => _icon = value ?? ""; }

    public IEnumerable<ValidationResult> Validate(ValidationContext validationContext)
    {
        if (MenuPages.All.All(p => p.Route != Route))
            yield return new ValidationResult("頁面不在可用清單中", [nameof(Route)]);
    }
}
