using CMS.API.Data;
using CMS.API.Models;
using CMS.API.Repositories;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.SqlClient;

namespace CMS.API.Controllers;

[ApiController]
[Route("api/course-groups")]
public class CourseGroupsController(ICourseGroupRepository repository) : ControllerBase
{
    [HttpGet]
    public Task<IEnumerable<CourseGroup>> GetAll() => repository.QueryAsync(new CourseGroupQuery());

    [HttpPost("query")]
    public Task<IEnumerable<CourseGroup>> Query(CourseGroupQuery query) => repository.QueryAsync(query);

    [HttpGet("{id:int}")]
    public async Task<ActionResult<CourseGroup>> Get(int id) =>
        await repository.GetAsync(id) is { } group ? group : GroupNotFound(id);

    [HttpPost]
    [ProducesResponseType<CourseGroup>(StatusCodes.Status201Created)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status400BadRequest)]
    public async Task<ActionResult<CourseGroup>> Create(CourseGroupRequest request)
    {
        request.Description = request.Description.Trim();
        var id = await repository.CreateAsync(request);
        return CreatedAtAction(nameof(Get), new { id }, await repository.GetAsync(id));
    }

    [HttpPut]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public async Task<ActionResult> Update(CourseGroupRequest request)
    {
        request.Description = request.Description.Trim();
        return await repository.UpdateAsync(request) ? NoContent() : GroupNotFound(request.Pkid ?? 0);
    }

    [HttpDelete("{id:int}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    public async Task<ActionResult> Delete(int id)
    {
        CourseGroupDeleteResult result;
        try
        {
            result = await repository.DeleteAsync(id);
        }
        catch (SqlException ex) when (ex.IsForeignKeyViolation())
        {
            // A PartnerCourseGroup added after the repository's check.
            result = CourseGroupDeleteResult.InUse;
        }

        if (result == CourseGroupDeleteResult.Deleted)
            return NoContent();
        if (result == CourseGroupDeleteResult.NotFound || await repository.GetAsync(id) is not { } group)
            return GroupNotFound(id);

        return Problem(
            detail: $"課程群組「{group.Description}」仍有 {group.CourseCount} 門課程、" +
                    $"{group.PartnerCourseGroupCount} 個合作廠商課程群組，無法刪除",
            statusCode: StatusCodes.Status409Conflict);
    }

    private ObjectResult GroupNotFound(int id) =>
        Problem(detail: $"找不到課程群組「{id}」", statusCode: StatusCodes.Status404NotFound);
}
