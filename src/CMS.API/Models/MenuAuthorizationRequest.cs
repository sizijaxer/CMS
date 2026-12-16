using System.ComponentModel.DataAnnotations;

namespace CMS.API.Models;

/// <summary>The changes of one save. Assignments that are not listed stay as they are.</summary>
public class MenuAuthorizationRequest : IValidatableObject
{
    public List<MenuAuthorizationAssignment> Add { get; set; } = [];
    public List<MenuAuthorizationAssignment> Remove { get; set; } = [];

    /// <summary>Model validation checks the fields of each entry, but lets a JSON null entry through.</summary>
    public IEnumerable<ValidationResult> Validate(ValidationContext validationContext)
    {
        if (Add.Concat(Remove).Any(a => a is null))
            yield return new ValidationResult("選單權限的變更不可為 null");
    }
}
