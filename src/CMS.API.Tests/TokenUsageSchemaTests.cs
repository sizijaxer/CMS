using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Dapper;

namespace CMS.API.Tests;

/// <summary>database/token-usage.sql: the usage tables, the daily view and the starting prices.</summary>
public class TokenUsageSchemaTests(CmsApiFixture fixture) : IClassFixture<CmsApiFixture>, IAsyncLifetime
{
    public Task InitializeAsync() => fixture.ResetDataAsync();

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
        decimal? cost = 0.01m)
    {
        await using var connection = fixture.Connect();
        await connection.ExecuteAsync("""
            INSERT INTO TokenUsageMessage (MessageId, SessionId, UserId, Project, Model, UsageTime, UsageDate,
                InputTokens, CacheCreationTokens, CacheReadTokens, OutputTokens, CostUsd)
            VALUES (@messageId, NEWID(), @userId, @project, @model, @usageDate, @usageDate,
                @input, @cacheWrite, @cacheRead, @output, @cost)
            """, new { messageId, userId, project, model, usageDate, input, cacheWrite, cacheRead, output, cost });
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
        var opus = await connection.QuerySingleAsync<(decimal Input, decimal CacheWrite, decimal CacheRead, decimal Output)>("""
            SELECT InputPerMTok, CacheWritePerMTok, CacheReadPerMTok, OutputPerMTok
            FROM ModelPrice WHERE Model = N'claude-opus-5-5'
            """);
        Assert.Equal((4m, 5m, 0.2m, 20m), opus);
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

    [Fact]
    public async Task A_model_has_one_price_per_effective_date()
    {
        await fixture.RunTokenUsageScriptAsync();
        await using var connection = fixture.Connect();

        await Assert.ThrowsAnyAsync<Exception>(() => connection.ExecuteAsync("""
            INSERT INTO ModelPrice (Model, EffectiveDate, InputPerMTok, CacheWritePerMTok, CacheReadPerMTok, OutputPerMTok)
            SELECT Model, EffectiveDate, 1, 1, 1, 1 FROM ModelPrice WHERE Model = N'claude-opus-5-5'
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
        await InsertMessage("msg_1", input: 10, cacheWrite: 20, cacheRead: 300, output: 4, cost: 0.5m);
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
