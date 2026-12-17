using System.ComponentModel.DataAnnotations;

namespace CMS.API.Models;

/// <summary>GET /api/token-usages?dateFrom=2026-12-01&amp;dateTo=2026-12-31. Dates are Taipei dates, both included.</summary>
public class TokenUsageQuery : IValidatableObject
{
    private const int MaxDays = 366;

    [Required(ErrorMessage = "起始日期為必填")]
    public DateOnly? DateFrom { get; set; }

    [Required(ErrorMessage = "結束日期為必填")]
    public DateOnly? DateTo { get; set; }

    public string? UserId { get; set; }
    public string? Project { get; set; }
    public string? Model { get; set; }

    public IEnumerable<ValidationResult> Validate(ValidationContext validationContext)
    {
        if (DateFrom is not { } from || DateTo is not { } to)
            yield break;
        if (to < from)
            yield return new("結束日期不可早於起始日期", [nameof(DateTo)]);
        else if (to.DayNumber - from.DayNumber + 1 > MaxDays)
            yield return new($"日期範圍不可超過 {MaxDays} 天", [nameof(DateTo)]);
    }
}
