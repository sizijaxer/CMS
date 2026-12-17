using CMS.API.Data;
using CMS.API.Models;
using CMS.API.Repositories;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.SqlClient;

namespace CMS.API.Controllers;

[ApiController]
[Route("api/courses")]
public class CoursesController(ICourseRepository repository) : ControllerBase
{
    /// <summary>Foreign keys a save can break, by constraint name, with the message for the unknown reference.</summary>
    private static readonly (string Constraint, string Message)[] UnknownReferences =
    [
        ("FK_Course_Partner", "所選的原廠不存在"),
        ("FK_Course_CourseGroup", "所選的課程群組不存在"),
        ("FK_Course_PublishStatus", "所選的上架狀態不存在"),
        ("FK_CourseInCertification_Certification", "所選的認證不存在"),
        ("FK_CourseJobCategories_JobCategory", "所選的職務類別不存在"),
    ];

    [HttpGet]
    public Task<IEnumerable<CourseListItem>> GetAll() => repository.QueryAsync(new CourseQuery());

    [HttpPost("query")]
    public Task<IEnumerable<CourseListItem>> Query(CourseQuery query) => repository.QueryAsync(query);

    [HttpGet("{id:int}")]
    public async Task<ActionResult<Course>> Get(int id) =>
        await repository.GetAsync(id) is { } course ? course : CourseNotFound(id);

    [HttpPost]
    [ProducesResponseType<Course>(StatusCodes.Status201Created)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    public async Task<ActionResult<Course>> Create(CourseRequest request)
    {
        Normalize(request);
        int id;
        try
        {
            id = await repository.CreateAsync(request);
        }
        catch (SqlException ex) when (ex.IsDuplicateKey())
        {
            return Problem(detail: $"簡介代碼「{request.CourseId}」已存在", statusCode: StatusCodes.Status409Conflict);
        }
        catch (SqlException ex) when (UnknownReference(ex) is { } message)
        {
            return Problem(detail: message, statusCode: StatusCodes.Status400BadRequest);
        }
        return CreatedAtAction(nameof(Get), new { id }, await repository.GetAsync(id));
    }

    [HttpPut]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public async Task<ActionResult> Update(CourseRequest request)
    {
        Normalize(request);
        try
        {
            return await repository.UpdateAsync(request) switch
            {
                CourseUpdateResult.Updated => NoContent(),
                CourseUpdateResult.CourseIdChanged => ValidationProblem(new ValidationProblemDetails(
                    new Dictionary<string, string[]> { [nameof(CourseRequest.CourseId)] = ["簡介代碼建立後不可修改"] })),
                _ => CourseNotFound(request.Pkid ?? 0),
            };
        }
        catch (SqlException ex) when (UnknownReference(ex) is { } message)
        {
            return Problem(detail: message, statusCode: StatusCodes.Status400BadRequest);
        }
    }

    [HttpDelete("{id:int}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    public async Task<ActionResult> Delete(int id)
    {
        try
        {
            return await repository.DeleteAsync(id) ? NoContent() : CourseNotFound(id);
        }
        catch (SqlException ex) when (ex.IsForeignKeyViolation())
        {
            var course = await repository.GetAsync(id);
            var parts = new List<string>();
            if (course?.FaqCount > 0) parts.Add($"{course.FaqCount} 則問答");
            if (course?.RelatedLinkCount > 0) parts.Add($"{course.RelatedLinkCount} 個相關連結");
            if (course?.HotCourseCount > 0) parts.Add($"{course.HotCourseCount} 個熱門課程設定");
            var name = course is null ? id.ToString() : $"{course.CourseId} {course.Title}";
            return Problem(
                detail: $"課程「{name}」仍有{(parts.Count > 0 ? " " + string.Join("、", parts) : "其他資料")}，無法刪除",
                statusCode: StatusCodes.Status409Conflict);
        }
    }

    private static string? UnknownReference(SqlException ex) =>
        ex.IsForeignKeyViolation()
            ? UnknownReferences.FirstOrDefault(r => ex.Message.Contains($"\"{r.Constraint}\"")).Message
            : null;

    private static void Normalize(CourseRequest request)
    {
        request.Title = request.Title.Trim();
        request.OfficialTitle = Blank(request.OfficialTitle);
        request.CourseId = request.CourseId.Trim();
        request.ProdCourseId = request.ProdCourseId.Trim();
        request.FriendlyUrl = request.FriendlyUrl.Trim();
        request.Material = Blank(request.Material);
        request.Objective = Blank(request.Objective);
        request.Target = Blank(request.Target);
        request.Prerequisites = Blank(request.Prerequisites);
        request.Outline = Blank(request.Outline);
        request.TowardCertOrExam = Blank(request.TowardCertOrExam);
        request.Note = Blank(request.Note);
        request.OtherInfo = Blank(request.OtherInfo);
    }

    private static string? Blank(string? text) => string.IsNullOrWhiteSpace(text) ? null : text.Trim();

    private ObjectResult CourseNotFound(int id) =>
        Problem(detail: $"找不到課程「{id}」", statusCode: StatusCodes.Status404NotFound);
}
