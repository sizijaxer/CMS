using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using CMS.API.Models;
using Dapper;

namespace CMS.API.Tests;

/// <summary>GET /api/token-usages: the Admin query over vTokenUsageDaily.</summary>
public class TokenUsagesApiTests(CmsApiFixture fixture) : IClassFixture<CmsApiFixture>, IAsyncLifetime
{
    private const string Url = "/api/token-usages";
    private readonly HttpClient _client = fixture.CreateClient();

    public Task InitializeAsync() => fixture.ResetDataAsync();

    public Task DisposeAsync() => Task.CompletedTask;

    private async Task InsertMessage(
        string messageId, string userId = "helen", string project = "sizijaxer/cms", string model = "claude-opus-5-5",
        string usageDate = "2026-12-17", long input = 1, long cacheWrite = 0, long cacheRead = 0, long output = 1,
        decimal? cost = 0.01m)
    {
        await using var connection = fixture.Connect();
        await connection.ExecuteAsync("""
            INSERT INTO TokenUsageMessage (MessageId, SessionId, UserId, Project, Model, UsageTime, UsageDate,
                InputTokens, CacheCreationTokens, CacheCreation1hTokens, CacheReadTokens, OutputTokens, CostUsd)
            VALUES (@messageId, NEWID(), @userId, @project, @model, @usageDate, @usageDate,
                @input, @cacheWrite, @cacheWrite, @cacheRead, @output, @cost)
            """, new { messageId, userId, project, model, usageDate, input, cacheWrite, cacheRead, output, cost });
    }

    private async Task<List<DailyTokenUsage>> Query(string query) =>
        (await _client.GetFromJsonAsync<List<DailyTokenUsage>>($"{Url}?{query}"))!;

    [Fact]
    public async Task Get_returns_one_row_per_user_date_project_and_model_with_totals()
    {
        await InsertMessage("msg_1", input: 10, cacheWrite: 20, cacheRead: 300, output: 4, cost: 0.5m);
        await InsertMessage("msg_2", input: 1, cacheWrite: 2, cacheRead: 30, output: 6, cost: 0.25m);

        var body = await _client.GetFromJsonAsync<JsonElement>($"{Url}?dateFrom=2026-12-17&dateTo=2026-12-17");

        Assert.Equal(
            """{"userId":"helen","usageDate":"2026-12-17","project":"sizijaxer/cms","model":"claude-opus-5-5","inputTokens":11,"cacheCreationTokens":22,"cacheReadTokens":330,"outputTokens":10,"totalInputTokens":363,"costUsd":0.750000,"hasUnpricedUsage":false}""",
            Assert.Single(body.EnumerateArray()).GetRawText());
    }

    [Fact]
    public async Task Get_includes_both_ends_of_the_range_and_nothing_outside_it()
    {
        foreach (var day in new[] { 14, 15, 16, 17, 18 })
            await InsertMessage($"msg_{day}", usageDate: $"2026-12-{day}");

        var rows = await Query("dateFrom=2026-12-15&dateTo=2026-12-17");

        Assert.Equal([new(2026, 12, 15), new(2026, 12, 16), new DateOnly(2026, 12, 17)], rows.Select(r => r.UsageDate));
    }

    [Theory]
    [InlineData("", "DateFrom", "起始日期為必填")]
    [InlineData("dateTo=2026-12-17", "DateFrom", "起始日期為必填")]
    [InlineData("dateFrom=2026-12-17", "DateTo", "結束日期為必填")]
    [InlineData("dateFrom=2026-12-17&dateTo=2026-12-16", "DateTo", "結束日期不可早於起始日期")]
    [InlineData("dateFrom=2027-01-01&dateTo=2028-01-02", "DateTo", "日期範圍不可超過 366 天")] // 367 days
    public async Task Get_with_a_missing_reversed_or_too_long_range_is_400(string query, string field, string message)
    {
        var response = await _client.GetAsync($"{Url}?{query}");

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var errors = (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("errors");
        Assert.Equal(message, errors.GetProperty(field)[0].GetString());
    }

    [Fact]
    public async Task Get_accepts_a_range_of_366_days()
    {
        await InsertMessage("msg_first", usageDate: "2028-01-01");
        await InsertMessage("msg_last", usageDate: "2028-12-31");

        Assert.Equal(2, (await Query("dateFrom=2028-01-01&dateTo=2028-12-31")).Count); // a leap year
    }

    [Theory]
    [InlineData("userId=miles@example.com", "miles@example.com|sizijaxer/cms|claude-opus-5-5")]
    [InlineData("project=other/repo", "helen|other/repo|claude-opus-5-5")]
    [InlineData("model=claude-haiku-5-5", "helen|sizijaxer/cms|claude-haiku-5-5")]
    [InlineData("userId=helen&project=sizijaxer/cms&model=claude-opus-5-5", "helen|sizijaxer/cms|claude-opus-5-5")]
    [InlineData("userId=miles@example.com&project=other/repo")] // filters combine
    [InlineData("userId=hel")] // whole values only
    [InlineData("project=sizijaxer")]
    [InlineData("model=claude-%25")] // no wildcards
    public async Task Get_filters_by_exact_user_project_and_model(string filter, params string[] expected)
    {
        await InsertMessage("msg_1");
        await InsertMessage("msg_2", userId: "miles@example.com");
        await InsertMessage("msg_3", project: "other/repo");
        await InsertMessage("msg_4", model: "claude-haiku-5-5");

        var rows = await Query($"dateFrom=2026-12-17&dateTo=2026-12-17&{filter}");

        Assert.Equal(expected, rows.Select(r => $"{r.UserId}|{r.Project}|{r.Model}"));
    }

    [Fact]
    public async Task Get_flags_rows_with_unpriced_usage()
    {
        await InsertMessage("msg_1", model: "all-priced", cost: 0.5m);
        await InsertMessage("msg_2", model: "none-priced", cost: null);
        await InsertMessage("msg_3", model: "some-priced", cost: 0.5m);
        await InsertMessage("msg_4", model: "some-priced", cost: null);

        var rows = await Query("dateFrom=2026-12-17&dateTo=2026-12-17");

        Assert.Equal(
            [("all-priced", 0.5m, false), ("none-priced", null, true), ("some-priced", 0.5m, true)],
            rows.Select(r => (r.Model, r.CostUsd, r.HasUnpricedUsage)));
    }
}
