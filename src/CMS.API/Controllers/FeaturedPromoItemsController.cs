using CMS.API.Data;
using CMS.API.Models;
using CMS.API.Repositories;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.SqlClient;

namespace CMS.API.Controllers;

/// <summary>There is no "get all": the table holds years of rows, and the page shows a week at a time.</summary>
[ApiController]
[Route("api/featured-promo-items")]
public class FeaturedPromoItemsController(IFeaturedPromoItemRepository repository) : ControllerBase
{
    [HttpPost("query")]
    public Task<IEnumerable<FeaturedPromoItem>> Query(FeaturedPromoItemQuery query) => repository.QueryAsync(query);

    [HttpGet("{id:int}")]
    public async Task<ActionResult<FeaturedPromoItem>> Get(int id) =>
        await repository.GetAsync(id) is { } item ? item : ItemNotFound(id);

    [HttpPost]
    [ProducesResponseType<FeaturedPromoItem>(StatusCodes.Status201Created)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    public async Task<ActionResult<FeaturedPromoItem>> Create(FeaturedPromoItemCreateRequest request)
    {
        Normalize(request);
        int id;
        try
        {
            id = await repository.CreateAsync(request);
        }
        catch (SqlException ex) when (ex.IsDuplicateKey())
        {
            return Problem(
                detail: $"{request.ScheduleOn:yyyy'/'MM'/'dd} 的版位 {request.Slot} 已有資料",
                statusCode: StatusCodes.Status409Conflict);
        }
        catch (SqlException ex) when (ex.IsForeignKeyViolation())
        {
            return UnknownReference(ex);
        }

        return CreatedAtAction(nameof(Get), new { id }, await repository.GetAsync(id));
    }

    [HttpPut]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public async Task<ActionResult> Update(FeaturedPromoItemUpdateRequest request)
    {
        Normalize(request);
        try
        {
            return await repository.UpdateAsync(request) ? NoContent() : ItemNotFound(request.Pkid ?? 0);
        }
        catch (SqlException ex) when (ex.IsForeignKeyViolation())
        {
            return UnknownReference(ex);
        }
    }

    /// <summary>Moves the item within its day, swapping with the item already in the slot.</summary>
    [HttpPut("{id:int}/slot")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public async Task<ActionResult> Move(int id, FeaturedPromoItemSlotRequest request) =>
        await repository.MoveAsync(id, request.Slot!.Value) ? NoContent() : ItemNotFound(id);

    [HttpDelete("{id:int}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public async Task<ActionResult> Delete(int id) =>
        await repository.DeleteAsync(id) ? NoContent() : ItemNotFound(id);

    private static void Normalize(FeaturedPromoItemContent request)
    {
        request.Topic = request.Topic.Trim();
        request.Description = request.Description.Trim();
    }

    private ObjectResult ItemNotFound(int id) =>
        Problem(detail: $"找不到上稿資料「{id}」", statusCode: StatusCodes.Status404NotFound);

    private ObjectResult UnknownReference(SqlException ex) =>
        Problem(
            detail: ex.Message.Contains("FK_FeaturedPromoItem_TrainingCenter") ? "所選的訓練中心不存在" : "所選的 PromoCode 不存在",
            statusCode: StatusCodes.Status400BadRequest);
}
