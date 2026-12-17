namespace CMS.API.Models;

/// <summary>
/// A Claude Code session's token usage, as the hook sends it. It names no user: the usage belongs to the report key's
/// owner, and any other field is ignored.
/// </summary>
public class TokenUsageReport
{
    /// <summary>Far above any real message, and low enough that costs and daily totals cannot overflow.</summary>
    public const long MaxTokens = 1_000_000_000;

    public string? SessionId { get; set; }
    public string? Project { get; set; }
    public List<TokenUsageReportMessage?>? Messages { get; set; }
}

/// <summary>One assistant message.</summary>
public class TokenUsageReportMessage
{
    public string? MessageId { get; set; }
    public string? Model { get; set; }

    /// <summary>UTC. A time with another offset is converted; one without an offset is taken as UTC.</summary>
    public DateTime? UsageTime { get; set; }

    /// <summary><see cref="UsageTime"/> in UTC, cut to the milliseconds that are stored, so it cannot round into the next date.</summary>
    internal DateTime? UsageTimeUtc => UsageTime is not { } time ? null
        : time.Kind == DateTimeKind.Unspecified ? Cut(DateTime.SpecifyKind(time, DateTimeKind.Utc))
        : Cut(time.ToUniversalTime());

    private static DateTime Cut(DateTime time) => time.AddTicks(-(time.Ticks % TimeSpan.TicksPerMillisecond));

    public long? InputTokens { get; set; }
    /// <summary>All cache writes, whatever their lifetime.</summary>
    public long? CacheCreationTokens { get; set; }
    /// <summary>The part of <see cref="CacheCreationTokens"/> that is kept for 1 hour, which has its own price.</summary>
    public long? CacheCreation1hTokens { get; set; }
    public long? CacheReadTokens { get; set; }
    public long? OutputTokens { get; set; }
}

/// <summary>How many of a report's messages were stored, and how many were stored before and left as they are.</summary>
public record TokenUsageReportResult(int Added, int Skipped);
