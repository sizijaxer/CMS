using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using CMS.API.Services;
using Dapper;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.DependencyInjection;

namespace CMS.API.Tests;

/// <summary>
/// Hosts the API plus <see cref="ReportKeyProbeController"/>, an endpoint that accepts only a report key, on a clock
/// (<see cref="Now"/>) that is years away from the database server's, so any time taken from the database shows.
/// </summary>
public class ReportKeyFixture : CmsApiFixture
{
    public static readonly DateTime Now = new(2030, 1, 2, 7, 30, 0);

    private sealed class FixedTime : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => new(Now, TimeSpan.Zero);
        public override TimeZoneInfo LocalTimeZone => TimeZoneInfo.Utc;
    }

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        base.ConfigureWebHost(builder);
        builder.ConfigureServices(services =>
        {
            services.AddControllers().AddApplicationPart(typeof(ReportKeyFixture).Assembly);
            services.AddSingleton<TimeProvider>(new FixedTime());
        });
    }
}

/// <summary>Test only: answers with the identity a report key signs in as.</summary>
[ApiController]
[Route("test/report-key-probe")]
[Authorize(AuthenticationSchemes = ReportKeyAuthentication.Scheme)]
public class ReportKeyProbeController : ControllerBase
{
    [HttpGet]
    public object Get() => new { sub = User.FindFirst("sub")?.Value, name = User.FindFirst("name")?.Value };
}

/// <summary>
/// The personal report key: managed by its owner under /api/auth/report-key with their JWT, and accepted as
/// `Authorization: ReportKey &lt;key&gt;` only by endpoints that ask for it.
/// </summary>
public class ReportKeyApiTests(ReportKeyFixture fixture) : IClassFixture<ReportKeyFixture>, IAsyncLifetime
{
    private const string Url = "/api/auth/report-key";
    private const string ProbeUrl = "/test/report-key-probe";

    // The fixture's clients carry a JWT for helen (Admin).
    private readonly HttpClient _client = fixture.CreateClient();

    public Task InitializeAsync() => fixture.ResetDataAsync();

    public Task DisposeAsync() => Task.CompletedTask;

    private HttpClient KeyClient(string? key)
    {
        var client = fixture.CreateClient();
        client.DefaultRequestHeaders.Authorization = key is null ? null : new AuthenticationHeaderValue("ReportKey", key);
        return client;
    }

    private async Task<string> CreateKey(HttpClient? client = null)
    {
        var response = await (client ?? _client).PostAsync(Url, null);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("key").GetString()!;
    }

    private async Task<JsonElement> Status(HttpClient? client = null)
    {
        var response = await (client ?? _client).GetAsync(Url);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return await response.Content.ReadFromJsonAsync<JsonElement>();
    }

    private sealed record KeyRow(string UserId, string KeyHash, DateTime CreatedTime, DateTime? LastUsedTime);

    private async Task<List<KeyRow>> Rows()
    {
        await using var connection = fixture.Connect();
        return (await connection.QueryAsync<KeyRow>(
            "SELECT UserId, KeyHash, CreatedTime, LastUsedTime FROM AppUserReportKey ORDER BY UserId")).AsList();
    }

    private sealed record Audit(string TableName, string UserName, string PrimaryKeyValues, string ActionType, string? ActionDesc);

    private async Task<List<Audit>> AuditRows()
    {
        await using var connection = fixture.Connect();
        return (await connection.QueryAsync<Audit>(
            "SELECT TableName, UserName, PrimaryKeyValues, ActionType, ActionDesc FROM RowAudit ORDER BY pkid")).AsList();
    }

    private static string Sha256(string key) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(key))).ToLowerInvariant();

    private async Task Deactivate(string userId)
    {
        await using var connection = fixture.Connect();
        await connection.ExecuteAsync("UPDATE AppUser SET IsActive = 0 WHERE UserId = @userId", new { userId });
    }

    private static async Task AssertProblem(HttpResponseMessage response, HttpStatusCode status, string text)
    {
        Assert.Equal(status, response.StatusCode);
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Contains(text, body.GetProperty("detail").GetString());
    }

    // ---- managing the key ----

    [Fact]
    public async Task Without_a_key_the_status_says_so()
    {
        var status = await Status();

        Assert.False(status.GetProperty("exists").GetBoolean());
        Assert.Equal(JsonValueKind.Null, status.GetProperty("createdTime").ValueKind);
    }

    [Fact]
    public async Task Creating_a_key_returns_it_once_and_stores_only_its_hash()
    {
        var key = await CreateKey();

        Assert.StartsWith("cmsrk_", key);
        Assert.True(key.Length >= 40, key);
        var row = Assert.Single(await Rows());
        Assert.Equal("helen", row.UserId);
        Assert.Equal(Sha256(key), row.KeyHash);
        Assert.Null(row.LastUsedTime);

        var status = await Status();
        Assert.True(status.GetProperty("exists").GetBoolean());
        Assert.NotEqual(JsonValueKind.Null, status.GetProperty("createdTime").ValueKind);
        var json = status.GetRawText();
        Assert.DoesNotContain(key, json);
        Assert.DoesNotContain(row.KeyHash, json);
        Assert.False(status.TryGetProperty("key", out _));
        Assert.False(status.TryGetProperty("keyHash", out _));
    }

    [Fact]
    public async Task Creating_again_replaces_the_key_at_once()
    {
        var old = await CreateKey();

        var replacement = await CreateKey();

        Assert.NotEqual(old, replacement);
        Assert.Equal(Sha256(replacement), Assert.Single(await Rows()).KeyHash);
        Assert.Equal(HttpStatusCode.Unauthorized, (await KeyClient(old).GetAsync(ProbeUrl)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await KeyClient(replacement).GetAsync(ProbeUrl)).StatusCode);
    }

    [Fact]
    public async Task Revoking_deletes_the_key()
    {
        var key = await CreateKey();

        var response = await _client.DeleteAsync(Url);

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        Assert.Empty(await Rows());
        Assert.False((await Status()).GetProperty("exists").GetBoolean());
        Assert.Equal(HttpStatusCode.Unauthorized, (await KeyClient(key).GetAsync(ProbeUrl)).StatusCode);
    }

    [Fact]
    public async Task Revoking_without_a_key_changes_nothing() =>
        Assert.Equal(HttpStatusCode.NoContent, (await _client.DeleteAsync(Url)).StatusCode);

    [Fact]
    public async Task Each_user_manages_only_their_own_key()
    {
        await using (var connection = fixture.Connect())
            await connection.ExecuteAsync(
                "INSERT INTO AppUser (UserId, UserName, IsActive, PasswordHash) VALUES (N'ann', N'Ann', 1, N'x')");
        var ann = fixture.CreateClient();
        ann.DefaultRequestHeaders.Authorization = new("Bearer", CmsApiFixture.CreateToken(userId: "ann", roles: "User"));
        await CreateKey();

        await CreateKey(ann);
        Assert.Equal(HttpStatusCode.NoContent, (await ann.DeleteAsync(Url)).StatusCode);

        Assert.Equal("helen", Assert.Single(await Rows()).UserId);
    }

    [Theory]
    [InlineData("GET")]
    [InlineData("POST")]
    [InlineData("DELETE")]
    public async Task An_inactive_user_is_404_and_gets_no_key(string method)
    {
        await Deactivate("helen");

        var response = await _client.SendAsync(new HttpRequestMessage(new HttpMethod(method), Url));

        await AssertProblem(response, HttpStatusCode.NotFound, "找不到使用者");
        Assert.Empty(await Rows());
    }

    [Fact]
    public async Task Managing_the_key_needs_a_JWT()
    {
        var key = await CreateKey();

        Assert.Equal(HttpStatusCode.Unauthorized, (await KeyClient(key).GetAsync(Url)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await KeyClient(key).PostAsync(Url, null)).StatusCode);
    }

    // ---- signing in with the key ----

    [Fact]
    public async Task A_valid_key_signs_in_as_its_owner_and_records_the_use()
    {
        var key = await CreateKey();

        var response = await KeyClient(key).GetAsync(ProbeUrl);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("helen", body.GetProperty("sub").GetString());
        Assert.Equal("Helen", body.GetProperty("name").GetString());
        Assert.NotNull(Assert.Single(await Rows()).LastUsedTime);
        Assert.NotEqual(JsonValueKind.Null, (await Status()).GetProperty("lastUsedTime").ValueKind);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("cmsrk_wrong")]
    public async Task A_missing_or_wrong_key_is_401(string? key)
    {
        await CreateKey();
        var client = KeyClient(null);
        if (key is not null)
            client.DefaultRequestHeaders.TryAddWithoutValidation("Authorization", $"ReportKey {key}");

        var response = await client.GetAsync(ProbeUrl);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        Assert.Contains("ReportKey", response.Headers.WwwAuthenticate.ToString());
    }

    [Fact]
    public async Task A_key_of_an_inactive_user_is_403()
    {
        var key = await CreateKey();
        await Deactivate("helen");

        var response = await KeyClient(key).GetAsync(ProbeUrl);

        await AssertProblem(response, HttpStatusCode.Forbidden, "停用");
    }

    [Fact]
    public async Task A_JWT_is_not_accepted_where_a_report_key_is_asked_for() =>
        Assert.Equal(HttpStatusCode.Unauthorized, (await _client.GetAsync(ProbeUrl)).StatusCode);

    [Fact]
    public async Task A_report_key_opens_nothing_else()
    {
        var key = await CreateKey();

        Assert.Equal(HttpStatusCode.Unauthorized, (await KeyClient(key).GetAsync("/api/courses")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await KeyClient(key).GetAsync("/api/auth/me")).StatusCode);
    }

    // ---- the system default password (PasswordGate) ----

    private async Task SetDefaultPassword(string userId)
    {
        await using var connection = fixture.Connect();
        await connection.ExecuteAsync("UPDATE AppUser SET PasswordHash = @hash WHERE UserId = @userId",
            new { hash = DefaultPasswordProvider.Hash("Test@1234"), userId });
    }

    [Theory]
    [InlineData("GET")]
    [InlineData("POST")]
    [InlineData("DELETE")]
    public async Task With_the_default_password_the_key_cannot_be_managed(string method)
    {
        await CreateKey();
        var before = await Rows();
        await SetDefaultPassword("helen");

        var response = await _client.SendAsync(new HttpRequestMessage(new HttpMethod(method), Url));

        await AssertProblem(response, HttpStatusCode.Forbidden, PasswordGate.Message);
        Assert.Equal(before, await Rows());
    }

    [Fact]
    public async Task With_the_default_password_the_key_still_works()
    {
        var key = await CreateKey();
        await SetDefaultPassword("helen");

        Assert.Equal(HttpStatusCode.OK, (await KeyClient(key).GetAsync(ProbeUrl)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await KeyClient(key).GetAsync("/api/courses")).StatusCode);
    }

    [Fact]
    public async Task The_key_survives_a_password_reset_that_ends_the_session()
    {
        var key = await CreateKey();

        var reset = await _client.PostAsync("/api/app-users/helen/reset-password", null);

        Assert.Equal(HttpStatusCode.NoContent, reset.StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await _client.GetAsync(Url)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await KeyClient(key).GetAsync(ProbeUrl)).StatusCode);
    }

    // ---- RowAudit ----

    [Fact]
    public async Task Key_changes_are_audited_without_the_key_or_its_hash()
    {
        var first = await CreateKey();
        var second = await CreateKey();
        await _client.DeleteAsync(Url);

        var rows = await AuditRows();

        Assert.Equal(
            ["Insert", "Update", "Delete"],
            rows.Select(r => r.ActionType));
        Assert.All(rows, r => Assert.Equal("AppUserReportKey", r.TableName));
        Assert.All(rows, r => Assert.Equal("Helen", r.UserName));
        Assert.Equal("helen", rows[0].ActionDesc);
        // CreatedTime is listed too unless both keys were made within datetime's 3 ms.
        Assert.StartsWith("KeyHash", rows[1].ActionDesc);
        Assert.Equal("helen", rows[2].ActionDesc);
        Assert.All(rows, r => Assert.DoesNotContain(Sha256(first), r.ActionDesc ?? ""));
        Assert.All(rows, r => Assert.DoesNotContain(Sha256(second), r.ActionDesc ?? ""));
    }

    [Fact]
    public async Task The_first_use_of_a_day_is_audited_and_later_uses_are_not()
    {
        var key = await CreateKey();

        await KeyClient(key).GetAsync(ProbeUrl);
        await KeyClient(key).GetAsync(ProbeUrl);

        var updates = (await AuditRows()).Where(r => r.ActionType == "Update").ToList();
        var use = Assert.Single(updates);
        Assert.Equal("LastUsedTime", use.ActionDesc);
        Assert.Equal("Helen", use.UserName);
    }

    [Fact]
    public async Task Key_times_come_from_the_API_clock_not_the_database()
    {
        var key = await CreateKey();
        await KeyClient(key).GetAsync(ProbeUrl);

        var row = Assert.Single(await Rows());

        Assert.Equal(ReportKeyFixture.Now, row.CreatedTime);
        Assert.Equal(ReportKeyFixture.Now, row.LastUsedTime);
    }

    [Fact]
    public async Task Deleting_a_user_removes_their_key_first()
    {
        await using (var connection = fixture.Connect())
            await connection.ExecuteAsync(
                "INSERT INTO AppUser (UserId, UserName, IsActive, PasswordHash) VALUES (N'ann', N'Ann', 1, N'x')");
        var ann = fixture.CreateClient();
        ann.DefaultRequestHeaders.Authorization = new("Bearer", CmsApiFixture.CreateToken(userId: "ann", roles: "User"));
        await CreateKey(ann);

        var response = await _client.DeleteAsync("/api/app-users/ann");

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        Assert.Empty(await Rows());
        Assert.Contains(await AuditRows(), r => r is { TableName: "AppUserReportKey", ActionType: "Delete", ActionDesc: "ann" });
    }
}
