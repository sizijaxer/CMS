using CMS.API.Data;
using CMS.API.Models;
using CMS.API.Repositories;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.SqlClient;

namespace CMS.API.Controllers;

[ApiController]
[Route("api/partners")]
public class PartnersController(IPartnerRepository repository) : ControllerBase
{
    [HttpGet]
    public Task<IEnumerable<Partner>> GetAll() => repository.QueryAsync(new PartnerQuery());

    [HttpPost("query")]
    public Task<IEnumerable<Partner>> Query(PartnerQuery query) => repository.QueryAsync(query);

    [HttpGet("{id:int}")]
    public async Task<ActionResult<Partner>> Get(int id) =>
        await repository.GetAsync(id) is { } partner ? partner : PartnerNotFound(id);

    [HttpPost]
    [ProducesResponseType<Partner>(StatusCodes.Status201Created)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status400BadRequest)]
    public async Task<ActionResult<Partner>> Create(PartnerRequest request)
    {
        Normalize(request);
        var id = await repository.CreateAsync(request);
        return CreatedAtAction(nameof(Get), new { id }, await repository.GetAsync(id));
    }

    [HttpPut]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public async Task<ActionResult> Update(PartnerRequest request)
    {
        Normalize(request);
        return await repository.UpdateAsync(request) ? NoContent() : PartnerNotFound(request.Pkid ?? 0);
    }

    [HttpDelete("{id:int}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    public async Task<ActionResult> Delete(int id)
    {
        try
        {
            return await repository.DeleteAsync(id) ? NoContent() : PartnerNotFound(id);
        }
        catch (SqlException ex) when (ex.IsForeignKeyViolation())
        {
            var name = (await repository.GetAsync(id))?.Name ?? id.ToString();
            return Problem(
                detail: $"合作廠商「{name}」仍被課程、認證、課程群組或促銷活動使用，無法刪除",
                statusCode: StatusCodes.Status409Conflict);
        }
    }

    private static void Normalize(PartnerRequest request)
    {
        request.Name = request.Name.Trim();
        request.AppKey = request.AppKey.Trim();
        request.NameOnPartnerMenu = request.NameOnPartnerMenu.Trim();
        request.NameOnCourseDetailPage = request.NameOnCourseDetailPage.Trim();
        request.ImageFilename = string.IsNullOrWhiteSpace(request.ImageFilename) ? null : request.ImageFilename.Trim();
    }

    private ObjectResult PartnerNotFound(int id) =>
        Problem(detail: $"找不到合作廠商「{id}」", statusCode: StatusCodes.Status404NotFound);
}
