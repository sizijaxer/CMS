using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;
using Microsoft.AspNetCore.Mvc.Infrastructure;

namespace CMS.API.Services;

/// <summary>
/// Answers a body that cannot be read with a 400 whose `detail` is the given text. The default 400 of
/// [ApiController] has no `detail`, and lists the JSON parser's English messages.
/// </summary>
[AttributeUsage(AttributeTargets.Method)]
public sealed class UnreadableBodyFilterAttribute : ActionFilterAttribute
{
    private readonly string _detail;

    public UnreadableBodyFilterAttribute(string detail)
    {
        _detail = detail;
        Order = -2001; // before [ApiController]'s own filter, at -2000
    }

    public override void OnActionExecuting(ActionExecutingContext context)
    {
        if (context.ModelState.IsValid)
            return;

        var factory = context.HttpContext.RequestServices.GetRequiredService<ProblemDetailsFactory>();
        context.Result = new ObjectResult(
            factory.CreateProblemDetails(context.HttpContext, StatusCodes.Status400BadRequest, detail: _detail))
        {
            StatusCode = StatusCodes.Status400BadRequest,
        };
    }
}
