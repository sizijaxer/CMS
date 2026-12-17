using System.Data;
using CMS.API.Data;
using CMS.API.Models;
using Dapper;
using Microsoft.Data.SqlClient;

namespace CMS.API.Repositories;

/// <summary>One message ready to store: checked, with its time in UTC and its date in Taipei.</summary>
public record TokenUsageMessageRow(
    string MessageId, string Model, DateTime UsageTime, DateOnly UsageDate,
    long InputTokens, long CacheCreationTokens, long CacheCreation1hTokens, long CacheReadTokens, long OutputTokens);

public interface ITokenUsageReportRepository
{
    /// <summary>
    /// Stores the messages that are not stored yet. If an id repeats within <paramref name="messages"/>, stores nothing
    /// and returns that id instead of a result.
    /// </summary>
    Task<(TokenUsageReportResult? Result, string? RepeatedMessageId)> StoreAsync(
        string userId, Guid sessionId, string project, IReadOnlyCollection<TokenUsageMessageRow> messages);
}

/// <summary>TokenUsageMessage is itself a log, so it writes no RowAudit (docs/adr/0003).</summary>
public class TokenUsageReportRepository(IDbConnectionFactory db) : ITokenUsageReportRepository
{
    public async Task<(TokenUsageReportResult? Result, string? RepeatedMessageId)> StoreAsync(
        string userId, Guid sessionId, string project, IReadOnlyCollection<TokenUsageMessageRow> messages)
    {
        await using var connection = (SqlConnection)await db.OpenAsync();
        await using var transaction = (SqlTransaction)await connection.BeginTransactionAsync();

        // A bulk copy rather than OPENJSON, which the CMS database's compatibility level (100) does not have.
        await connection.ExecuteAsync("""
            CREATE TABLE #Report (
                MessageId nvarchar(100) COLLATE DATABASE_DEFAULT NOT NULL,
                Model nvarchar(100) COLLATE DATABASE_DEFAULT NOT NULL,
                UsageTime datetime2(3) NOT NULL,
                UsageDate date NOT NULL,
                InputTokens bigint NOT NULL,
                CacheCreationTokens bigint NOT NULL,
                CacheCreation1hTokens bigint NOT NULL,
                CacheReadTokens bigint NOT NULL,
                OutputTokens bigint NOT NULL)
            """, transaction: transaction);
        using (var bulk = new SqlBulkCopy(connection, SqlBulkCopyOptions.Default, transaction))
        {
            bulk.DestinationTableName = "#Report";
            await bulk.WriteToServerAsync(ToTable(messages));
        }

        // Asked of the database: the MessageId column takes ids as equal that differ in case, width or trailing spaces.
        var repeated = await connection.ExecuteScalarAsync<string?>(
            "SELECT TOP (1) MIN(MessageId) FROM #Report GROUP BY MessageId HAVING COUNT(*) > 1", transaction: transaction);
        if (repeated is not null)
            return (null, repeated);

        // One report at a time, until the commit: two that share messages would otherwise both find them missing, and
        // the second insert would fail on the primary key or deadlock.
        await connection.ExecuteAsync("""
            DECLARE @result int;
            EXEC @result = sp_getapplock @Resource = N'TokenUsageMessage', @LockMode = 'Exclusive', @LockOwner = 'Transaction';
            IF @result < 0 THROW 50000, 'Could not lock TokenUsageMessage.', 1;
            """, transaction: transaction);

        var added = await connection.ExecuteAsync("""
            INSERT INTO TokenUsageMessage (MessageId, SessionId, UserId, Project, Model, UsageTime, UsageDate,
                InputTokens, CacheCreationTokens, CacheCreation1hTokens, CacheReadTokens, OutputTokens, CostUsd)
            SELECT r.MessageId, @sessionId, @userId, @project, r.Model, r.UsageTime, r.UsageDate,
                r.InputTokens, r.CacheCreationTokens, r.CacheCreation1hTokens, r.CacheReadTokens, r.OutputTokens,
                -- Counts are at most 10 digits (TokenUsageReport.MaxTokens), which keeps the sum inside decimal(38):
                -- five products of decimal(29, 6) add up to decimal(33, 6).
                (CAST(r.InputTokens AS decimal(10, 0)) * p.InputPerMTok
                    + CAST(r.CacheCreationTokens - r.CacheCreation1hTokens AS decimal(10, 0)) * p.CacheWritePerMTok
                    + CAST(r.CacheCreation1hTokens AS decimal(10, 0)) * p.CacheWrite1hPerMTok
                    + CAST(r.CacheReadTokens AS decimal(10, 0)) * p.CacheReadPerMTok
                    + CAST(r.OutputTokens AS decimal(10, 0)) * p.OutputPerMTok) / 1000000
            FROM #Report r
            OUTER APPLY (
                SELECT TOP (1) InputPerMTok, CacheWritePerMTok, CacheWrite1hPerMTok, CacheReadPerMTok, OutputPerMTok
                FROM ModelPrice
                WHERE Model = r.Model AND EffectiveDate <= r.UsageDate
                ORDER BY EffectiveDate DESC) p
            WHERE NOT EXISTS (SELECT 1 FROM TokenUsageMessage m WHERE m.MessageId = r.MessageId)
            """, new { sessionId, userId, project }, transaction);
        await transaction.CommitAsync();
        return (new TokenUsageReportResult(added, messages.Count - added), null);
    }

    /// <summary>The rows in the column order of #Report.</summary>
    private static DataTable ToTable(IEnumerable<TokenUsageMessageRow> messages)
    {
        var table = new DataTable();
        table.Columns.Add("MessageId", typeof(string));
        table.Columns.Add("Model", typeof(string));
        table.Columns.Add("UsageTime", typeof(DateTime));
        table.Columns.Add("UsageDate", typeof(DateTime));
        table.Columns.Add("InputTokens", typeof(long));
        table.Columns.Add("CacheCreationTokens", typeof(long));
        table.Columns.Add("CacheCreation1hTokens", typeof(long));
        table.Columns.Add("CacheReadTokens", typeof(long));
        table.Columns.Add("OutputTokens", typeof(long));
        foreach (var m in messages)
        {
            table.Rows.Add(m.MessageId, m.Model, m.UsageTime, m.UsageDate.ToDateTime(TimeOnly.MinValue),
                m.InputTokens, m.CacheCreationTokens, m.CacheCreation1hTokens, m.CacheReadTokens, m.OutputTokens);
        }
        return table;
    }
}
