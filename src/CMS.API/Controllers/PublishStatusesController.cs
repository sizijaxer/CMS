using CMS.API.Data;
using CMS.API.Models;
using CMS.API.Repositories;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.SqlClient;

namespace CMS.API.Controllers;

[ApiController]
[Route("api/publish-statuses")]
public class PublishStatusesController(IPublishStatusRepository repository) : ControllerBase
{
    [HttpGet]
    public Task<IEnumerable<PublishStatus>> GetAll() => repository.QueryAsync(new PublishStatusQuery());

    [HttpPost("query")]
    public Task<IEnumerable<PublishStatus>> Query(PublishStatusQuery query) => repository.QueryAsync(query);

    [HttpGet("{id:int}")]
    public async Task<ActionResult<PublishStatus>> Get(int id) =>
        await repository.GetAsync(id) is { } status ? status : StatusNotFound(id);

    [HttpPost]
    [ProducesResponseType<PublishStatus>(StatusCodes.Status201Created)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    public async Task<ActionResult<PublishStatus>> Create(PublishStatusRequest request)
    {
        request.Description = request.Description.Trim();
        var id = request.Pkid!.Value; // [Required]
        try
        {
            await repository.CreateAsync(request);
        }
        catch (SqlException ex) when (ex.IsDuplicateKey())
        {
            return Problem(detail: $"主代碼「{id}」已存在", statusCode: StatusCodes.Status409Conflict);
        }

        return CreatedAtAction(nameof(Get), new { id }, await repository.GetAsync(id));
    }

    [HttpPut]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public async Task<ActionResult> Update(PublishStatusRequest request)
    {
        request.Description = request.Description.Trim();
        return await repository.UpdateAsync(request) ? NoContent() : StatusNotFound(request.Pkid!.Value);
    }

    [HttpDelete("{id:int}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    public async Task<ActionResult> Delete(int id)
    {
        try
        {
            return await repository.DeleteAsync(id) ? NoContent() : StatusNotFound(id);
        }
        catch (SqlException ex) when (ex.IsForeignKeyViolation())
        {
            return Problem(
                detail: $"發布狀態「{id}」仍被課程或促銷活動使用，無法刪除", statusCode: StatusCodes.Status409Conflict);
        }
    }

    private ObjectResult StatusNotFound(int id) =>
        Problem(detail: $"找不到發布狀態「{id}」", statusCode: StatusCodes.Status404NotFound);
}
