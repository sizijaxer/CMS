using Microsoft.AspNetCore.Diagnostics;
using Microsoft.AspNetCore.Mvc;

namespace CMS.API.Services;

/// <summary>
/// The response for any exception no controller handled, called by UseExceptionHandler: always the same 500
/// ProblemDetails, with nothing from the exception in it. UseExceptionHandler itself logs the full exception first,
/// so it is not logged again here (ExceptionHandlingTests fails if that ever stops).
/// </summary>
public class UnhandledExceptionHandler : IExceptionHandler
{
    public const string Message = "發生未預期的錯誤，請稍後再試 (An unexpected error occurred.)";

    public async ValueTask<bool> TryHandleAsync(
        HttpContext context, Exception exception, CancellationToken cancellationToken)
    {
        context.Response.StatusCode = StatusCodes.Status500InternalServerError;
        // Written directly, not through IProblemDetailsService: that declines when the Accept header does not take
        // JSON, and the exception would then reach the developer exception page.
        await context.Response.WriteAsJsonAsync(
            new ProblemDetails
            {
                Type = "https://tools.ietf.org/html/rfc9110#section-15.6.1",
                Title = "An error occurred while processing your request.",
                Status = StatusCodes.Status500InternalServerError,
                Detail = Message,
            },
            options: null, contentType: "application/problem+json", cancellationToken);
        return true;
    }
}
