using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Dapper;

namespace CMS.API.Tests;

/// <summary>database/token-usage.sql: the usage tables, the daily view and the starting prices.</summary>
public class TokenUsageSchemaTests(CmsApiFixture fixture) : IClassFixture<CmsApiFixture>, IAsyncLifetime
{
    public async Task InitializeAsync()
    {
        await fixture.ResetDataAsync();
        // As on the CMS database.
        await using var connection = fixture.Connect();
        await connection.ExecuteAsync("ALTER DATABASE CURRENT SET COMPATIBILITY_LEVEL = 100");
    }

    public Task DisposeAsync() => Task.CompletedTask;

    private async Task<string> Prices()
    {
        await using var connection = fixture.Connect();
        return await connection.QuerySingleAsync<string>(
            "SELECT (SELECT * FROM ModelPrice ORDER BY Model, EffectiveDate FOR JSON PATH)");
    }

    private async Task InsertMessage(
        string messageId, string userId = "helen", string project = "sizijaxer/cms", string model = "claude-opus-5-5",
        string usageDate = "2026-12-17", long input = 1, long cacheWrite = 0, long cacheRead = 0, long output = 1,
        decimal? cost = 0.01m, long cacheWrite1h = 0)
    {
        await using var connection = fixture.Connect();
        await connection.ExecuteAsync("""
            INSERT INTO TokenUsageMessage (MessageId, SessionId, UserId, Project, Model, UsageTime, UsageDate,
                InputTokens, CacheCreationTokens, CacheCreation1hTokens, CacheReadTokens, OutputTokens, CostUsd)
            VALUES (@messageId, NEWID(), @userId, @project, @model, @usageDate, @usageDate,
                @input, @cacheWrite, @cacheWrite1h, @cacheRead, @output, @cost)
            """, new { messageId, userId, project, model, usageDate, input, cacheWrite, cacheWrite1h, cacheRead, output, cost });
    }

    private record DailyRow(
        string UserId, DateTime UsageDate, string Project, string Model, long InputTokens, long CacheCreationTokens,
        long CacheReadTokens, long OutputTokens, long TotalInputTokens, decimal? CostUsd, bool HasUnpricedUsage);

    private async Task<List<DailyRow>> Daily()
    {
        await using var connection = fixture.Connect();
        return (await connection.QueryAsync<DailyRow>(
            "SELECT * FROM vTokenUsageDaily ORDER BY UserId, UsageDate, Project, Model")).AsList();
    }

    [Fact]
    public async Task Script_seeds_prices_for_the_current_models()
    {
        await fixture.RunTokenUsageScriptAsync();

        await using var connection = fixture.Connect();
        var models = (await connection.QueryAsync<string>("SELECT Model FROM ModelPrice")).AsList();
        Assert.Contains("claude-opus-5-5", models);
        Assert.Contains("claude-sonnet-5-5", models);
        Assert.Contains("claude-haiku-5-5", models);
        Assert.Contains("claude-fable-5-2", models);
        var opus = await connection.QuerySingleAsync<(decimal Input, decimal CacheWrite, decimal CacheWrite1h, decimal CacheRead, decimal Output)>("""
            SELECT InputPerMTok, CacheWritePerMTok, CacheWrite1hPerMTok, CacheReadPerMTok, OutputPerMTok
            FROM ModelPrice WHERE Model = N'claude-opus-5-5'
            """);
        Assert.Equal((4m, 5m, 8m, 0.2m, 20m), opus);
    }

    [Fact]
    public async Task Running_the_script_again_keeps_later_price_changes()
    {
        await fixture.RunTokenUsageScriptAsync();
        await using (var connection = fixture.Connect())
            await connection.ExecuteAsync(
                "UPDATE ModelPrice SET OutputPerMTok = 99 WHERE Model = N'claude-opus-5-5'");
        var before = await Prices();

        await fixture.RunTokenUsageScriptAsync();

        Assert.Equal(before, await Prices());
    }

    /// <summary>The two tables as the script first made them: cache writes without a 1-hour count and price.</summary>
    private async Task CreateFirstVersionTables()
    {
        await using var connection = fixture.Connect();
        await connection.ExecuteAsync("""
            DROP TABLE TokenUsageMessage;
            DROP TABLE ModelPrice;
            CREATE TABLE TokenUsageMessage(
                MessageId nvarchar(100) NOT NULL,
                SessionId uniqueidentifier NOT NULL,
                UserId nvarchar(200) NOT NULL,
                Project nvarchar(200) NOT NULL,
                Model nvarchar(100) NOT NULL,
                UsageTime datetime2(3) NOT NULL,
                UsageDate date NOT NULL,
                InputTokens bigint NOT NULL,
                CacheCreationTokens bigint NOT NULL,
                CacheReadTokens bigint NOT NULL,
                OutputTokens bigint NOT NULL,
                CostUsd decimal(18, 6) NULL,
                CONSTRAINT PK_TokenUsageMessage PRIMARY KEY CLUSTERED (MessageId),
                CONSTRAINT FK_TokenUsageMessage_AppUser FOREIGN KEY (UserId) REFERENCES AppUser (UserId));
            CREATE INDEX IX_TokenUsageMessage_UserId_UsageDate ON TokenUsageMessage (UserId, UsageDate);
            CREATE TABLE ModelPrice(
                pkid int IDENTITY(1,1) NOT NULL,
                Model nvarchar(100) NOT NULL,
                EffectiveDate date NOT NULL,
                InputPerMTok decimal(18, 6) NOT NULL,
                CacheWritePerMTok decimal(18, 6) NOT NULL,
                CacheReadPerMTok decimal(18, 6) NOT NULL,
                OutputPerMTok decimal(18, 6) NOT NULL,
                CONSTRAINT PK_ModelPrice PRIMARY KEY CLUSTERED (pkid),
                CONSTRAINT UQ_ModelPrice_Model_EffectiveDate UNIQUE (Model, EffectiveDate));
            """);
    }

    private async Task<string> Columns()
    {
        await using var connection = fixture.Connect();
        return string.Join("\n", await connection.QueryAsync<string>("""
            SELECT CONCAT(OBJECT_NAME(object_id), '.', name, ' ', TYPE_NAME(user_type_id), ' ', max_length, ' ',
                precision, ',', scale, ' null:', is_nullable, ' default:', default_object_id)
            FROM sys.columns
            WHERE object_id IN (OBJECT_ID('TokenUsageMessage'), OBJECT_ID('ModelPrice'), OBJECT_ID('vTokenUsageDaily'))
            ORDER BY OBJECT_NAME(object_id), column_id
            """));
    }

    private async Task<string> Usage()
    {
        await using var connection = fixture.Connect();
        return await connection.QuerySingleAsync<string>(
            "SELECT (SELECT * FROM TokenUsageMessage ORDER BY MessageId FOR JSON PATH)");
    }

    [Fact]
    public async Task The_script_upgrades_the_first_version_once_and_keeps_its_prices_and_usage()
    {
        var newDatabase = await Columns();
        await CreateFirstVersionTables();
        await using var connection = fixture.Connect();
        // An edited starting price, an added one, and usage stored with and without a cost.
        await connection.ExecuteAsync("""
            INSERT INTO ModelPrice (Model, EffectiveDate, InputPerMTok, CacheWritePerMTok, CacheReadPerMTok, OutputPerMTok)
            VALUES (N'claude-opus-5-5', '2026-01-01', 3.5, 6, 0.3, 99), (N'claude-new', '2026-05-01', 0.123456, 1, 2, 3);
            INSERT INTO TokenUsageMessage (MessageId, SessionId, UserId, Project, Model, UsageTime, UsageDate,
                InputTokens, CacheCreationTokens, CacheReadTokens, OutputTokens, CostUsd)
            VALUES (N'msg_1', NEWID(), N'helen', N'p', N'claude-opus-5-5', '2026-12-17', '2026-12-17', 1, 20, 3, 4, 0.5),
                (N'msg_2', NEWID(), N'helen', N'p', N'claude-unknown', '2026-12-17', '2026-12-17', 1, 20, 3, 4, NULL);
            """);

        await fixture.RunTokenUsageScriptAsync();

        Assert.Equal(newDatabase, await Columns());
        Assert.Equal(
            [("claude-new", 0.123456m, 1m, 0.246912m, 2m, 3m), ("claude-opus-5-5", 3.5m, 6m, 7m, 0.3m, 99m)],
            await connection.QueryAsync<(string, decimal, decimal, decimal, decimal, decimal)>("""
                SELECT Model, InputPerMTok, CacheWritePerMTok, CacheWrite1hPerMTok, CacheReadPerMTok, OutputPerMTok
                FROM ModelPrice ORDER BY Model
                """));
        Assert.Equal(
            [("msg_1", 1L, 20L, 0L, 3L, 4L, 0.5m), ("msg_2", 1L, 20L, 0L, 3L, 4L, null)],
            await connection.QueryAsync<(string, long, long, long, long, long, decimal?)>("""
                SELECT MessageId, InputTokens, CacheCreationTokens, CacheCreation1hTokens, CacheReadTokens, OutputTokens, CostUsd
                FROM TokenUsageMessage ORDER BY MessageId
                """));

        // Later changes, which a second run must not overwrite.
        await connection.ExecuteAsync("""
            UPDATE ModelPrice SET CacheWrite1hPerMTok = 9 WHERE Model = N'claude-new';
            UPDATE TokenUsageMessage SET CacheCreation1hTokens = 15 WHERE MessageId = N'msg_1';
            """);
        var (prices, usage) = (await Prices(), await Usage());

        await fixture.RunTokenUsageScriptAsync();

        Assert.Equal((newDatabase, prices, usage), (await Columns(), await Prices(), await Usage()));
    }

    [Fact]
    public async Task A_model_has_one_price_per_effective_date()
    {
        await fixture.RunTokenUsageScriptAsync();
        await using var connection = fixture.Connect();

        await Assert.ThrowsAnyAsync<Exception>(() => connection.ExecuteAsync("""
            INSERT INTO ModelPrice (Model, EffectiveDate, InputPerMTok, CacheWritePerMTok, CacheWrite1hPerMTok, CacheReadPerMTok, OutputPerMTok)
            SELECT Model, EffectiveDate, 1, 1, 1, 1, 1 FROM ModelPrice WHERE Model = N'claude-opus-5-5'
            """));
    }

    [Fact]
    public async Task A_message_is_stored_once()
    {
        await InsertMessage("msg_1");

        await Assert.ThrowsAnyAsync<Exception>(() => InsertMessage("msg_1"));
    }

    [Fact]
    public async Task Daily_view_has_one_row_per_user_date_project_and_model()
    {
        await InsertMessage("msg_1", input: 10, cacheWrite: 20, cacheRead: 300, output: 4, cost: 0.5m, cacheWrite1h: 15);
        await InsertMessage("msg_2", input: 1, cacheWrite: 2, cacheRead: 30, output: 6, cost: 0.25m);
        await InsertMessage("msg_3", model: "claude-haiku-5-5");
        await InsertMessage("msg_4", project: "other/repo");
        await InsertMessage("msg_5", usageDate: "2026-12-18");
        await InsertMessage("msg_6", userId: "miles@example.com");

        var rows = await Daily();

        Assert.Equal(6 - 1, rows.Count);
        var grouped = rows.Single(r =>
            r is { UserId: "helen", Project: "sizijaxer/cms", Model: "claude-opus-5-5" }
            && r.UsageDate == new DateTime(2026, 12, 17));
        Assert.Equal(
            new DailyRow("helen", new DateTime(2026, 12, 17), "sizijaxer/cms", "claude-opus-5-5",
                11, 22, 330, 10, 363, 0.75m, false),
            grouped);
    }

    [Fact]
    public async Task Daily_view_flags_usage_without_a_price()
    {
        await InsertMessage("msg_1", cost: 0.5m);
        await InsertMessage("msg_2", cost: null);

        var row = Assert.Single(await Daily());

        Assert.True(row.HasUnpricedUsage);
        Assert.Equal(0.5m, row.CostUsd);
    }

    [Fact]
    public async Task A_user_with_usage_cannot_be_deleted()
    {
        await InsertMessage("msg_1", userId: "miles@example.com");

        var response = await fixture.CreateClient().DeleteAsync("/api/app-users/miles@example.com");

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        var detail = (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("detail").GetString();
        Assert.Contains("用量", detail);
    }
}
