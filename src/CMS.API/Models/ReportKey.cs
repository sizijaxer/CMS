namespace CMS.API.Models;

/// <summary>Whether the signed-in user has a report key, and when it was created and last used. Never the key or its hash.</summary>
public record ReportKeyStatus(bool Exists, DateTime? CreatedTime, DateTime? LastUsedTime);

/// <summary>A new report key: the only time the key itself is returned.</summary>
public record CreatedReportKey(string Key, DateTime CreatedTime);
