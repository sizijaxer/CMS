using System.ComponentModel.DataAnnotations;

namespace CMS.API.Models;

/// <summary>One RowAudit row as the history shows it.</summary>
public class RowAuditRecord
{
    /// <summary>Server local time, as RowAudit stores it.</summary>
    public DateTime DateTime { get; set; }
    public string UserName { get; set; } = "";
    /// <summary>Insert, Update or Delete.</summary>
    public string ActionType { get; set; } = "";
    public string? ActionDesc { get; set; }
}

/// <summary>Picks one record: GET /api/row-audits?tableName=Course&amp;pkid=123.</summary>
public class RowAuditQuery
{
    [Required(ErrorMessage = "tableName 為必填")]
    [StringLength(50, ErrorMessage = "tableName 不可超過 50 字")]
    public string TableName { get; set; } = "";

    [Required(ErrorMessage = "pkid 為必填")]
    public int? Pkid { get; set; }
}
