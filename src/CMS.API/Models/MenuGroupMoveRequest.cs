using System.ComponentModel.DataAnnotations;

namespace CMS.API.Models;

public class MenuGroupMoveRequest
{
    public const string Up = "up";
    public const string Down = "down";

    /// <summary>up or down: one place, among all groups.</summary>
    [AllowedValues(Up, Down, ErrorMessage = "移動方向須為 up 或 down")]
    public string? Direction { get; set; }
}
