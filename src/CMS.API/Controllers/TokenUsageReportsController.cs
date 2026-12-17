using System.Security.Claims;
using CMS.API.Data;
using CMS.API.Models;
using CMS.API.Repositories;
using CMS.API.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.SqlClient;

namespace CMS.API.Controllers;

/// <summary>
/// Where the Claude Code hook reports a session's token usage. It accepts a report key and nothing else
/// (docs/adr/0002); the usage belongs to the key's owner, whatever the body says.
/// </summary>
[ApiController]
[Authorize(AuthenticationSchemes = ReportKeyAuthentication.Scheme)]
[Route("api/token-usages")]
public class TokenUsageReportsController(ITokenUsageReportRepository repository, TimeProvider time) : ControllerBase
{
    /// <summary>Stores the messages not stored before; the others are skipped. A report with any fault is refused whole.</summary>
    [HttpPost]
    [UnreadableBodyFilter("回報內容格式不正確")]
    [ProducesResponseType<TokenUsageReportResult>(StatusCodes.Status200OK)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status403Forbidden)]
    public async Task<ActionResult<TokenUsageReportResult>> Report(TokenUsageReport report)
    {
        if (TokenUsageReportRules.FindFault(report, TaipeiTime.Today(time)) is { } fault)
            return Refused(fault);

        try
        {
            var (result, repeatedId) = await repository.StoreAsync(
                User.FindFirstValue("sub")!, Guid.Parse(report.SessionId!), report.Project!,
                report.Messages!.Select(m => ToRow(m!)).ToList());
            return result is null ? Refused($"MessageId「{repeatedId}」在回報中重複") : result;
        }
        catch (SqlException ex) when (ex.IsForeignKeyViolation())
        {
            return Refused("回報金鑰的使用者不存在，可能已被刪除");
        }
    }

    private static TokenUsageMessageRow ToRow(TokenUsageReportMessage message)
    {
        var usageTime = message.UsageTimeUtc!.Value;
        return new TokenUsageMessageRow(
            message.MessageId!, message.Model!, usageTime, TaipeiTime.DateOf(usageTime), message.InputTokens!.Value,
            message.CacheCreationTokens!.Value, message.CacheCreation1hTokens!.Value, message.CacheReadTokens!.Value,
            message.OutputTokens!.Value);
    }

    private ObjectResult Refused(string detail) => Problem(detail: detail, statusCode: StatusCodes.Status400BadRequest);
}
