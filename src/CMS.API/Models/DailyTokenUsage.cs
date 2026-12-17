namespace CMS.API.Models;

/// <summary>One vTokenUsageDaily row: a user's usage of one model in one project on one date.</summary>
public class DailyTokenUsage
{
    public string UserId { get; set; } = "";
    /// <summary>The date in Taipei.</summary>
    public DateOnly UsageDate { get; set; }
    public string Project { get; set; } = "";
    public string Model { get; set; } = "";
    public long InputTokens { get; set; }
    public long CacheCreationTokens { get; set; }
    public long CacheReadTokens { get; set; }
    public long OutputTokens { get; set; }
    /// <summary>Input, cache write and cache read together.</summary>
    public long TotalInputTokens { get; set; }
    /// <summary>The cost of the priced messages; null when none has a price.</summary>
    public decimal? CostUsd { get; set; }
    /// <summary>True when any message has no price, so <see cref="CostUsd"/> is incomplete.</summary>
    public bool HasUnpricedUsage { get; set; }
}
