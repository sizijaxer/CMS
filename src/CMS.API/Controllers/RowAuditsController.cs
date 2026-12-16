using CMS.API.Models;
using CMS.API.Repositories;
using Microsoft.AspNetCore.Mvc;

namespace CMS.API.Controllers;

[ApiController]
[Route("api/row-audits")]
public class RowAuditsController(IRowAuditRepository repository) : ControllerBase
{
    /// <summary>One record's change history, newest first; empty when it has none or the table is unknown.</summary>
    [HttpGet]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status400BadRequest)]
    public Task<IEnumerable<RowAuditRecord>> Get([FromQuery] RowAuditQuery query) =>
        repository.GetHistoryAsync(query.TableName.Trim(), query.Pkid!.Value); // both [Required]
}
