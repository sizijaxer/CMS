using System.ComponentModel.DataAnnotations;

namespace CMS.API.Models;

public class MenuMoveRequest
{
    public const string Up = "up";
    public const string Down = "down";

    /// <summary>up or down: one place, among all groups, or among the items of the same group.</summary>
    [AllowedValues(Up, Down, ErrorMessage = "移動方向須為 up 或 down")]
    public string? Direction { get; set; }
}
