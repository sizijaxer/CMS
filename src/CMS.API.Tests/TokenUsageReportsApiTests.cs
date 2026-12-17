using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.RegularExpressions;
using CMS.API.Services;
using Dapper;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Controllers;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.DependencyInjection;

namespace CMS.API.Tests;

/// <summary>
/// Hosts the API on a clock where it is already 2030-03-11 in Taipei, still 2030-03-10 in UTC and in the server's own
/// time zone, and years away from the database server's clock: a "today" taken from anywhere but Taipei time shows.
/// </summary>
public class TokenUsageReportFixture : CmsApiFixture
{
    private sealed class FixedTime : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => new(2030, 3, 10, 20, 30, 0, TimeSpan.Zero);

        public override TimeZoneInfo LocalTimeZone { get; } =
            TimeZoneInfo.CreateCustomTimeZone("Test", TimeSpan.FromHours(-10), "Test", "Test");
    }

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        base.ConfigureWebHost(builder);
        builder.ConfigureServices(services => services.AddSingleton<TimeProvider>(new FixedTime()));
    }
}

/// <summary>POST /api/token-usages: a Claude Code session's usage, sent by the hook with its user's report key.</summary>
public class TokenUsageReportsApiTests(TokenUsageReportFixture fixture)
    : IClassFixture<TokenUsageReportFixture>, IAsyncLifetime
{
    private const string Url = "/api/token-usages";
    private const string Session = "11111111-2222-3333-4444-555555555555";
    private const string OtherSession = "99999999-2222-3333-4444-555555555555";
    private const string Noon = "2030-03-10T04:00:00Z";

    private HttpClient _hook = null!;

    public async Task InitializeAsync()
    {
        await fixture.ResetDataAsync();
        // As on the CMS database, so SQL that needs a newer level (OPENJSON) fails here and not there.
        await using (var connection = fixture.Connect())
            await connection.ExecuteAsync("ALTER DATABASE CURRENT SET COMPATIBILITY_LEVEL = 100");
        _hook = KeyClient(await CreateKey());
    }

    public Task DisposeAsync() => Task.CompletedTask;

    private async Task<string> CreateKey()
    {
        // The fixture's clients carry a JWT for helen.
        var response = await fixture.CreateClient().PostAsync("/api/auth/report-key", null);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("key").GetString()!;
    }

    private HttpClient KeyClient(string key)
    {
        var client = fixture.CreateClient();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("ReportKey", key);
        return client;
    }

    /// <summary>One message as the hook sends it, with <paramref name="changes"/> on top; a null value removes the field.</summary>
    private static Dictionary<string, object?> Message(string id, params (string Field, object? Value)[] changes)
    {
        var message = new Dictionary<string, object?>
        {
            ["messageId"] = id,
            ["model"] = "claude-opus-5-5",
            ["usageTime"] = Noon,
            ["inputTokens"] = 1,
            ["cacheCreationTokens"] = 2,
            ["cacheCreation1hTokens"] = 0,
            ["cacheReadTokens"] = 3,
            ["outputTokens"] = 4,
        };
        foreach (var (field, value) in changes)
        {
            if (value is null)
                message.Remove(field);
            else
                message[field] = value;
        }
        return message;
    }

    private static object Report(params object?[] messages) =>
        new { sessionId = Session, project = "sizijaxer/cms", messages };

    private async Task AssertStored(object report, int added, int skipped) =>
        await AssertStored(await _hook.PostAsJsonAsync(Url, report), added, skipped);

    private static async Task AssertStored(HttpResponseMessage response, int added, int skipped)
    {
        Assert.True(response.StatusCode == HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal((added, skipped), (body.GetProperty("added").GetInt32(), body.GetProperty("skipped").GetInt32()));
    }

    private sealed record Row(
        string MessageId, Guid SessionId, string UserId, string Project, string Model, DateTime UsageTime,
        DateTime UsageDate, long InputTokens, long CacheCreationTokens, long CacheReadTokens, long OutputTokens,
        decimal? CostUsd, long CacheCreation1hTokens);

    // There is no endpoint yet that reads single messages, so stored rows are read from the database.
    private async Task<List<Row>> Rows()
    {
        await using var connection = fixture.Connect();
        return (await connection.QueryAsync<Row>("SELECT * FROM TokenUsageMessage ORDER BY MessageId")).AsList();
    }

    // ---- storing ----

    [Fact]
    public async Task A_report_is_stored_one_row_per_message()
    {
        await AssertStored(
            Report(
                Message("msg_1", ("inputTokens", 10), ("cacheCreationTokens", 20), ("cacheCreation1hTokens", 15),
                    ("cacheReadTokens", 30), ("outputTokens", 40)),
                Message("msg_2", ("model", "claude-haiku-5-5"))),
            added: 2, skipped: 0);

        var rows = await Rows();
        Assert.Equal(
            new Row("msg_1", Guid.Parse(Session), "helen", "sizijaxer/cms", "claude-opus-5-5",
                new DateTime(2030, 3, 10, 4, 0, 0), new DateTime(2030, 3, 10), 10, 20, 30, 40, null, 15),
            rows[0]);
        Assert.Equal(("msg_2", "claude-haiku-5-5"), (rows[1].MessageId, rows[1].Model));
    }

    [Fact]
    public async Task Sending_the_same_report_twice_adds_nothing_the_second_time()
    {
        var report = Report(Message("msg_1"), Message("msg_2"));
        await AssertStored(report, added: 2, skipped: 0);
        var before = await Rows();

        await AssertStored(report, added: 0, skipped: 2);

        Assert.Equal(before, await Rows());
    }

    [Fact]
    public async Task History_copied_into_another_session_adds_only_the_new_messages()
    {
        await AssertStored(Report(Message("msg_1"), Message("msg_2")), added: 2, skipped: 0);

        // The copy differs in every other field: a stored message is never replaced.
        await AssertStored(
            new
            {
                sessionId = OtherSession,
                project = "other/repo",
                messages = new[] { Message("msg_1", ("outputTokens", 999)), Message("msg_2"), Message("msg_3") },
            },
            added: 1, skipped: 2);

        var rows = await Rows();
        Assert.Equal(["msg_1", "msg_2", "msg_3"], rows.Select(r => r.MessageId));
        Assert.Equal([Guid.Parse(Session), Guid.Parse(Session), Guid.Parse(OtherSession)], rows.Select(r => r.SessionId));
        Assert.Equal(4, rows[0].OutputTokens);
    }

    [Fact]
    public async Task A_stored_message_id_is_recognised_in_another_case()
    {
        await AssertStored(Report(Message("msg_a")), added: 1, skipped: 0);

        await AssertStored(Report(Message("MSG_A"), Message("msg_b")), added: 1, skipped: 1);

        Assert.Equal(["msg_a", "msg_b"], (await Rows()).Select(r => r.MessageId));
    }

    [Fact]
    public async Task Overlapping_reports_at_the_same_moment_store_each_message_once()
    {
        for (var round = 0; round < 5; round++)
        {
            // Six reports of 300 messages, each sharing 200 with the next, every other one in reverse order.
            var reports = Enumerable.Range(0, 6).Select(i =>
            {
                var ids = Enumerable.Range(i * 100, 300).Select(n => $"msg_{round}_{n:0000}");
                return Report((i % 2 == 0 ? ids : ids.Reverse()).Select(id => Message(id)).ToArray<object?>());
            });

            var responses = await Task.WhenAll(reports.Select(r => _hook.PostAsJsonAsync(Url, r)));

            var added = 0;
            foreach (var response in responses)
            {
                Assert.True(response.StatusCode == HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
                var body = await response.Content.ReadFromJsonAsync<JsonElement>();
                added += body.GetProperty("added").GetInt32();
                Assert.Equal(300, body.GetProperty("added").GetInt32() + body.GetProperty("skipped").GetInt32());
            }
            Assert.Equal(800, added);
            Assert.Equal(800 * (round + 1), (await Rows()).Count);
        }
    }

    [Fact]
    public async Task The_usage_belongs_to_the_keys_owner_whatever_the_report_says()
    {
        await AssertStored(
            new
            {
                userId = "miles@example.com",
                sessionId = Session,
                project = "sizijaxer/cms",
                messages = new[] { Message("msg_1", ("userId", "miles@example.com")) },
            },
            added: 1, skipped: 0);

        Assert.Equal("helen", Assert.Single(await Rows()).UserId);
    }

    // ---- date ----

    [Theory]
    [InlineData("2030-03-09T15:59:59.999Z", "2030-03-09T15:59:59.999", "2030-03-09")]
    [InlineData("2030-03-09T16:00:00Z", "2030-03-09T16:00:00", "2030-03-10")]
    [InlineData("2030-03-09T23:59:00Z", "2030-03-09T23:59:00", "2030-03-10")]
    // Rounded to the column's milliseconds this would be 16:00, the next date's first moment.
    [InlineData("2030-03-09T15:59:59.9999Z", "2030-03-09T15:59:59.999", "2030-03-09")]
    // Another offset is converted; no offset means UTC, not the server's time zone.
    [InlineData("2030-03-10T01:00:00+09:00", "2030-03-09T16:00:00", "2030-03-10")]
    [InlineData("2030-03-09T16:00:00", "2030-03-09T16:00:00", "2030-03-10")]
    public async Task The_usage_date_is_the_Taipei_date_of_the_UTC_time(string sent, string storedTime, string storedDate)
    {
        await AssertStored(Report(Message("msg_1", ("usageTime", sent))), added: 1, skipped: 0);

        var row = Assert.Single(await Rows());
        Assert.Equal(DateTime.Parse(storedTime), row.UsageTime);
        Assert.Equal(DateTime.Parse(storedDate), row.UsageDate);
    }

    // ---- cost ----

    private async Task AddPrice(
        string model, string effectiveDate, decimal input, decimal cacheWrite, decimal cacheRead, decimal output,
        decimal cacheWrite1h = 0)
    {
        await using var connection = fixture.Connect();
        await connection.ExecuteAsync("""
            INSERT INTO ModelPrice (Model, EffectiveDate, InputPerMTok, CacheWritePerMTok, CacheWrite1hPerMTok, CacheReadPerMTok, OutputPerMTok)
            VALUES (@model, @effectiveDate, @input, @cacheWrite, @cacheWrite1h, @cacheRead, @output)
            """, new { model, effectiveDate, input, cacheWrite, cacheWrite1h, cacheRead, output });
    }

    [Fact]
    public async Task Each_kind_of_token_is_charged_at_its_own_price()
    {
        await AddPrice("claude-opus-5-5", "2030-01-01", input: 4, cacheWrite: 5, cacheRead: 0.2m, output: 20);

        await AssertStored(
            Report(
                Message("msg_1", ("inputTokens", 1_000_000), ("cacheCreationTokens", 2_000_000),
                    ("cacheReadTokens", 10_000_000), ("outputTokens", 100_000)),
                Message("msg_2", ("inputTokens", 3), ("cacheCreationTokens", 1000), ("cacheReadTokens", 21),
                    ("outputTokens", 7))),
            added: 2, skipped: 0);

        // 4 + 10 + 2 + 2, and 0.000012 + 0.005 + 0.0000042 + 0.00014 rounded to six places.
        Assert.Equal([18m, 0.005156m], (await Rows()).Select(r => r.CostUsd));
    }

    [Theory]
    [InlineData(2_000_000, 500_000, 11.5)] // 1.5M at 5 and 0.5M at 8
    [InlineData(2_000_000, 0, 10)]
    [InlineData(2_000_000, 2_000_000, 16)]
    public async Task One_hour_cache_writes_are_charged_at_their_own_price(int cacheCreation, int oneHour, decimal cost)
    {
        await AddPrice("claude-opus-5-5", "2030-01-01", input: 0, cacheWrite: 5, cacheRead: 0, output: 0, cacheWrite1h: 8);

        await AssertStored(
            Report(Message("msg_1", ("cacheCreationTokens", cacheCreation), ("cacheCreation1hTokens", oneHour))),
            added: 1, skipped: 0);

        Assert.Equal(cost, Assert.Single(await Rows()).CostUsd);
    }

    [Fact]
    public async Task The_price_is_the_one_in_effect_on_the_Taipei_usage_date()
    {
        await AddPrice("claude-opus-5-5", "2030-01-01", 1, 0, 0, 0);
        await AddPrice("claude-opus-5-5", "2030-03-09", 2, 0, 0, 0);
        await AddPrice("claude-opus-5-5", "2030-03-11", 3, 0, 0, 0);

        await AssertStored(
            Report(
                Message("msg_1", ("inputTokens", 1_000_000), ("usageTime", "2030-03-08T15:59:59Z")),
                Message("msg_2", ("inputTokens", 1_000_000), ("usageTime", "2030-03-08T16:00:00Z")),
                Message("msg_3", ("inputTokens", 1_000_000), ("usageTime", "2030-03-10T15:59:59Z")),
                Message("msg_4", ("inputTokens", 1_000_000), ("usageTime", "2030-03-10T16:00:00Z"))),
            added: 4, skipped: 0);

        Assert.Equal([1m, 2m, 2m, 3m], (await Rows()).Select(r => r.CostUsd));
    }

    [Fact]
    public async Task Usage_without_a_price_in_effect_is_stored_without_a_cost()
    {
        await AddPrice("claude-opus-5-5", "2030-03-11", 1, 1, 1, 1);

        await AssertStored(
            Report(Message("msg_1", ("model", "claude-unknown")), Message("msg_2"),
                Message("msg_3", ("usageTime", "2030-03-10T16:00:00Z"))),
            added: 3, skipped: 0);

        Assert.Equal([null, null, 0.00001m], (await Rows()).Select(r => r.CostUsd));
    }

    // ---- refused reports ----

    /// <summary>400 with a Chinese detail containing <paramref name="text"/>, and nothing written.</summary>
    private async Task AssertRefused(HttpContent content, string text)
    {
        var response = await _hook.PostAsync(Url, content);

        var body = await response.Content.ReadAsStringAsync();
        Assert.True(response.StatusCode == HttpStatusCode.BadRequest, body);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
        Assert.Contains(text, JsonSerializer.Deserialize<JsonElement>(body).GetProperty("detail").GetString());
        Assert.Empty(await Rows());
    }

    private Task AssertRefused(object report, string text) => AssertRefused(JsonContent.Create(report), text);

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("not-a-guid")]
    public Task A_session_id_that_is_not_a_guid_is_refused(string? sessionId) =>
        AssertRefused(new { sessionId, project = "p", messages = new[] { Message("msg_1") } }, "SessionId");

    [Fact]
    public async Task A_report_without_messages_is_refused()
    {
        await AssertRefused(Report(), "沒有任何訊息");
        await AssertRefused(new { sessionId = Session, project = "p" }, "沒有任何訊息");
        await AssertRefused(Report(Message("msg_1"), null), "第 2 則");
    }

    [Fact]
    public async Task At_most_5000_messages_are_accepted()
    {
        object?[] Messages(int count) => Enumerable.Range(1, count).Select(n => (object?)Message($"msg_{n}")).ToArray();

        await AssertRefused(Report(Messages(5001)), "5,000");
        await AssertStored(Report(Messages(5000)), added: 5000, skipped: 0);
    }

    [Theory]
    [InlineData("msg_1")]
    // The message id column ignores case, full width and trailing spaces, so these are the same id there.
    [InlineData("MSG_1")]
    [InlineData("msg_１")]
    [InlineData("msg_1 ")]
    public Task A_message_id_repeated_in_the_report_is_refused(string again) =>
        AssertRefused(Report(Message("msg_1"), Message("msg_2"), Message(again)), "重複");

    [Fact]
    public async Task A_repeated_message_id_is_refused_even_when_it_is_already_stored()
    {
        await AssertStored(Report(Message("msg_1")), added: 1, skipped: 0);

        var response = await _hook.PostAsJsonAsync(Url, Report(Message("msg_1"), Message("msg_1"), Message("msg_2")));

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Single(await Rows());
    }

    [Theory]
    [InlineData("inputTokens")]
    [InlineData("cacheCreationTokens")]
    [InlineData("cacheCreation1hTokens")]
    [InlineData("cacheReadTokens")]
    [InlineData("outputTokens")]
    public async Task A_missing_negative_or_impossible_token_count_is_refused(string field)
    {
        await AssertRefused(Report(Message("msg_1"), Message("msg_2", (field, -1))), "第 2 則");
        await AssertRefused(Report(Message("msg_1", (field, null))), "第 1 則");
        await AssertRefused(Report(Message("msg_1", (field, 1_000_000_001))), "第 1 則");
        await AssertRefused(Report(Message("msg_1", (field, long.MaxValue))), "第 1 則");
    }

    [Fact]
    public Task More_1_hour_cache_writes_than_cache_writes_are_refused() =>
        AssertRefused(
            Report(Message("msg_1"), Message("msg_2", ("cacheCreationTokens", 20), ("cacheCreation1hTokens", 21))),
            "第 2 則訊息：CacheCreation1hTokens 不可超過 CacheCreationTokens");

    [Fact]
    public async Task The_largest_token_counts_accepted_can_be_priced_and_totalled()
    {
        await AddPrice("claude-opus-5-5", "2030-01-01", 10, 10, 10, 50, cacheWrite1h: 20);
        const int max = 1_000_000_000;

        await AssertStored(
            Report(Message("msg_1", ("inputTokens", max), ("cacheCreationTokens", max),
                ("cacheCreation1hTokens", max / 2), ("cacheReadTokens", max), ("outputTokens", max))),
            added: 1, skipped: 0);

        Assert.Equal(85_000m, Assert.Single(await Rows()).CostUsd);
    }

    [Theory]
    [InlineData("2030-03-11T16:00:00Z")] // tomorrow in Taipei
    [InlineData("2029-12-10T15:59:59.999Z")] // 91 days ago in Taipei
    [InlineData("9999-12-31T23:59:59Z")]
    [InlineData("0001-01-01T00:00:00Z")]
    [InlineData(null)]
    public Task A_date_after_today_or_over_90_days_ago_is_refused(string? usageTime) =>
        AssertRefused(Report(Message("msg_1"), Message("msg_2", ("usageTime", usageTime))), "第 2 則");

    [Fact]
    public Task Today_and_90_days_ago_are_accepted() =>
        AssertStored(
            Report(Message("msg_1", ("usageTime", "2030-03-11T15:59:59.999Z")),
                Message("msg_2", ("usageTime", "2029-12-10T16:00:00Z"))),
            added: 2, skipped: 0);

    [Fact]
    public async Task A_missing_or_overlong_text_is_refused()
    {
        foreach (var (field, max) in new[] { ("messageId", 100), ("model", 100) })
        {
            await AssertRefused(Report(Message("msg_1", (field, null))), "第 1 則");
            await AssertRefused(Report(Message("msg_1", (field, " "))), "第 1 則");
            await AssertRefused(Report(Message("msg_1", (field, new string('x', max + 1)))), "第 1 則");
        }
        foreach (var project in new[] { null, " ", new string('x', 201) })
            await AssertRefused(new { sessionId = Session, project, messages = new[] { Message("msg_1") } }, "Project");
    }

    [Fact]
    public Task Texts_of_the_greatest_length_are_accepted() =>
        AssertStored(
            new
            {
                sessionId = Session,
                project = new string('專', 200),
                messages = new[] { Message(new string('x', 100), ("model", new string('y', 100))) },
            },
            added: 1, skipped: 0);

    [Theory]
    [InlineData("")]
    [InlineData("null")]
    [InlineData("[]")]
    [InlineData("{ not json")]
    [InlineData("""{"sessionId":12}""")]
    [InlineData("""{"sessionId":"\ud800"}""")]
    [InlineData("""{"messages":[{"inputTokens":1.5}]}""")]
    [InlineData("""{"messages":[{"inputTokens":99999999999999999999}]}""")]
    [InlineData("""{"messages":[{"usageTime":"yesterday"}]}""")]
    public async Task A_body_that_cannot_be_read_is_refused_without_exception_text(string json)
    {
        var content = new StringContent(json, System.Text.Encoding.UTF8, "application/json");
        await AssertRefused(content, "格式不正確");

        var response = await _hook.PostAsync(Url, new StringContent(json, System.Text.Encoding.UTF8, "application/json"));
        var body = await response.Content.ReadAsStringAsync();
        Assert.DoesNotContain("JSON", body);
        Assert.DoesNotContain("CMS.API", body);
    }

    // ---- who may report ----

    [Fact]
    public async Task Only_a_current_report_key_may_report()
    {
        var report = Report(Message("msg_1"));
        var jwt = fixture.CreateClient();

        Assert.Equal(HttpStatusCode.Unauthorized, (await jwt.PostAsJsonAsync(Url, report)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await KeyClient("cmsrk_wrong").PostAsJsonAsync(Url, report)).StatusCode);
        await using (var connection = fixture.Connect())
            await connection.ExecuteAsync("UPDATE AppUser SET IsActive = 0 WHERE UserId = N'helen'");
        Assert.Equal(HttpStatusCode.Forbidden, (await _hook.PostAsJsonAsync(Url, report)).StatusCode);
        Assert.Empty(await Rows());
    }

    // ---- the system default password (PasswordGate), which locks JWTs only ----

    private const string DefaultPassword = "Test@1234"; // seeded in SysConfig

    private async Task GiveHelenTheDefaultPassword()
    {
        await using var connection = fixture.Connect();
        await connection.ExecuteAsync("UPDATE AppUser SET PasswordHash = @hash WHERE UserId = N'helen'",
            new { hash = DefaultPasswordProvider.Hash(DefaultPassword) });
    }

    /// <summary>With the JWT of helen, an Admin. The same route as the report.</summary>
    private Task<HttpResponseMessage> QueryUsage() =>
        fixture.CreateClient().GetAsync($"{Url}?dateFrom=2030-03-01&dateTo=2030-03-31");

    [Fact]
    public async Task With_the_default_password_a_report_is_stored_but_an_Admin_cannot_query_usage()
    {
        Assert.Equal(HttpStatusCode.OK, (await QueryUsage()).StatusCode);
        await GiveHelenTheDefaultPassword();

        await AssertStored(Report(Message("msg_1")), added: 1, skipped: 0);

        var row = Assert.Single(await Rows());
        Assert.Equal(("msg_1", "helen"), (row.MessageId, row.UserId));
        var query = await QueryUsage();
        Assert.Equal(HttpStatusCode.Forbidden, query.StatusCode);
        Assert.Equal(PasswordGate.Code,
            (await query.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("code").GetString());
    }

    [Fact]
    public async Task Reports_go_on_after_the_password_is_changed()
    {
        await GiveHelenTheDefaultPassword();
        var change = await fixture.CreateClient().PostAsJsonAsync("/api/auth/change-password",
            new { currentPassword = DefaultPassword, newPassword = "New-pass2", confirmPassword = "New-pass2" });
        Assert.Equal(HttpStatusCode.OK, change.StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await QueryUsage()).StatusCode); // the older JWT has ended

        await AssertStored(Report(Message("msg_1")), added: 1, skipped: 0);

        Assert.Equal("helen", Assert.Single(await Rows()).UserId);
    }

    [Fact]
    public async Task Reports_go_on_after_the_password_is_reset()
    {
        var reset = await fixture.CreateClient().PostAsync("/api/app-users/helen/reset-password", null);
        Assert.Equal(HttpStatusCode.NoContent, reset.StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await QueryUsage()).StatusCode); // the older JWT has ended

        await AssertStored(Report(Message("msg_1")), added: 1, skipped: 0);

        Assert.Equal("helen", Assert.Single(await Rows()).UserId);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task The_report_key_opens_no_other_endpoint(bool defaultPassword)
    {
        if (defaultPassword)
            await GiveHelenTheDefaultPassword();
        var others = fixture.Services.GetRequiredService<EndpointDataSource>().Endpoints.OfType<RouteEndpoint>()
            .Where(e => e.Metadata.GetMetadata<ControllerActionDescriptor>() is { } action &&
                $"{action.ControllerName}.{action.ActionName}" is not ("TokenUsageReports.Report" or "Auth.Login"))
            .SelectMany(e => e.Metadata.GetMetadata<HttpMethodMetadata>()!.HttpMethods,
                (e, method) => (Method: method, Path: Regex.Replace(e.RoutePattern.RawText!, @"\{[^}]*\}", "1")))
            .ToList();
        Assert.Contains(("GET", "api/token-usages"), others);

        foreach (var (method, path) in others)
        {
            var response = await _hook.SendAsync(new HttpRequestMessage(new HttpMethod(method), "/" + path));
            Assert.True(response.StatusCode == HttpStatusCode.Unauthorized, $"{method} {path}: {response.StatusCode}");
        }
    }
}
