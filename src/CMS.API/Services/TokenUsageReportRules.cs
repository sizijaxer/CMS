using CMS.API.Models;

namespace CMS.API.Services;

/// <summary>
/// What a usage report must satisfy before any of it is stored. A message id repeated within the report is found when
/// storing, because only the database knows which ids its collation takes as equal.
/// </summary>
public static class TokenUsageReportRules
{
    public const int MaxMessages = 5000;
    public const int MaxAgeDays = 90;

    /// <summary>The first fault, in Chinese, or null.</summary>
    public static string? FindFault(TokenUsageReport report, DateOnly today)
    {
        if (!Guid.TryParse(report.SessionId, out _))
            return "SessionId 必須是 GUID";
        if (TextFault("Project", report.Project, 200) is { } projectFault)
            return projectFault;
        if (report.Messages is not { Count: > 0 } messages)
            return "回報中沒有任何訊息";
        if (messages.Count > MaxMessages)
            return $"一次最多回報 {MaxMessages:N0} 則訊息，此回報有 {messages.Count:N0} 則";

        // Compared as UTC moments: adding 8 hours to a time at the end of the calendar would overflow.
        var earliest = TaipeiTime.StartOf(today.AddDays(-MaxAgeDays));
        var end = TaipeiTime.StartOf(today.AddDays(1));
        for (var i = 0; i < messages.Count; i++)
        {
            if (MessageFault(messages[i], earliest, end) is { } fault)
                return $"第 {i + 1} 則訊息：{fault}";
        }
        return null;
    }

    private static string? MessageFault(TokenUsageReportMessage? message, DateTime earliest, DateTime end)
    {
        if (message is null)
            return "不可為 null";
        if (message.UsageTimeUtc is not { } time)
            return "UsageTime 為必填";
        if (time < earliest || time >= end)
            return $"使用日期（台北時間）不可晚於今天，也不可早於 {MaxAgeDays} 天前";

        return TextFault("MessageId", message.MessageId, 100)
            ?? TextFault("Model", message.Model, 100)
            ?? CountFault("InputTokens", message.InputTokens)
            ?? CountFault("CacheCreationTokens", message.CacheCreationTokens)
            ?? CountFault("CacheCreation1hTokens", message.CacheCreation1hTokens)
            ?? (message.CacheCreation1hTokens > message.CacheCreationTokens
                ? "CacheCreation1hTokens 不可超過 CacheCreationTokens" : null)
            ?? CountFault("CacheReadTokens", message.CacheReadTokens)
            ?? CountFault("OutputTokens", message.OutputTokens);
    }

    private static string? TextFault(string field, string? value, int maxLength) =>
        string.IsNullOrWhiteSpace(value) ? $"{field} 為必填"
        : value.Length > maxLength ? $"{field} 不可超過 {maxLength} 字"
        : null;

    private static string? CountFault(string field, long? value) => value switch
    {
        null => $"{field} 為必填",
        < 0 => $"{field} 不可為負數",
        > TokenUsageReport.MaxTokens => $"{field} 不可超過 {TokenUsageReport.MaxTokens:N0}",
        _ => null,
    };
}
