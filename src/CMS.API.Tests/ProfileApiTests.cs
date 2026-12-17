using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Dapper;

namespace CMS.API.Tests;

/// <summary>PUT /api/auth/profile: the signed-in user changes only their own UserName.</summary>
public class ProfileApiTests(CmsApiFixture fixture) : IClassFixture<CmsApiFixture>, IAsyncLifetime
{
    // The fixture's clients carry a token for helen (Admin).
    private readonly HttpClient _client = fixture.CreateClient();

    public Task InitializeAsync() => fixture.ResetDataAsync();

    public Task DisposeAsync() => Task.CompletedTask;

    private record Row(string UserId, string UserName, bool IsActive, string PasswordHash);

    private async Task<Row> Read(string userId)
    {
        await using var connection = fixture.Connect();
        return await connection.QuerySingleAsync<Row>(
            "SELECT UserId, UserName, IsActive, PasswordHash FROM AppUser WHERE UserId = @userId", new { userId });
    }

    private async Task<List<string>> Roles(string userId)
    {
        await using var connection = fixture.Connect();
        return (await connection.QueryAsync<string>(
            "SELECT RoleId FROM AppUserRole WHERE UserId = @userId ORDER BY RoleId", new { userId })).AsList();
    }

    private Task<HttpResponseMessage> Put(object body, HttpClient? client = null) =>
        (client ?? _client).PutAsJsonAsync("/api/auth/profile", body);

    private HttpClient ClientFor(string userId)
    {
        var client = fixture.CreateClient();
        client.DefaultRequestHeaders.Authorization = new("Bearer", CmsApiFixture.CreateToken(userId: userId));
        return client;
    }

    [Fact]
    public async Task Updates_UserName_of_the_token_user_trimmed()
    {
        var response = await Put(new { userName = "  Helen Chen  " });

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("helen", body.GetProperty("userId").GetString());
        Assert.Equal("Helen Chen", body.GetProperty("userName").GetString());
        Assert.Equal("Helen Chen", (await Read("helen")).UserName);
    }

    [Fact]
    public async Task Ignores_UserId_and_roles_in_the_body()
    {
        var before = await Read("miles@example.com");

        var response = await Put(new { userId = "miles@example.com", userName = "Renamed", roleIds = new[] { "User" } });

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("helen", body.GetProperty("userId").GetString());
        Assert.Equal("Renamed", (await Read("helen")).UserName);
        Assert.Equal(before, await Read("miles@example.com"));
        Assert.Equal(["Admin"], await Roles("helen"));
    }

    [Fact]
    public async Task Changes_nothing_but_UserName()
    {
        var before = await Read("helen");

        await Put(new { userName = "Renamed", isActive = false, passwordHash = "x", userId = "nora" });

        Assert.Equal(before with { UserName = "Renamed" }, await Read("helen"));
        await using var connection = fixture.Connect();
        Assert.Equal(0, await connection.ExecuteScalarAsync<int>("SELECT COUNT(*) FROM AppUser WHERE UserId = N'nora'"));
    }

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    [InlineData("\t\n")]
    [InlineData(null)]
    public async Task Rejects_empty_or_whitespace_UserName(string? userName)
    {
        var response = await Put(new { userName });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Contains("使用者名稱為必填", await response.Content.ReadAsStringAsync());
        Assert.Equal("Helen", (await Read("helen")).UserName);
    }

    [Fact]
    public async Task Rejects_missing_UserName()
    {
        var response = await Put(new { });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("Helen", (await Read("helen")).UserName);
    }

    [Fact]
    public async Task Accepts_200_characters_after_trimming_and_rejects_201()
    {
        Assert.Equal(HttpStatusCode.OK, (await Put(new { userName = $"  {new string('名', 200)}  " })).StatusCode);
        Assert.Equal(200, (await Read("helen")).UserName.Length);

        var response = await Put(new { userName = new string('名', 201) });
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Contains("不可超過 200 字", await response.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task Without_token_is_401()
    {
        var anonymous = fixture.CreateClient();
        anonymous.DefaultRequestHeaders.Authorization = null;

        Assert.Equal(HttpStatusCode.Unauthorized, (await Put(new { userName = "X" }, anonymous)).StatusCode);
        Assert.Equal("Helen", (await Read("helen")).UserName);
    }

    [Fact]
    public async Task Inactive_user_is_404_and_unchanged()
    {
        var response = await Put(new { userName = "X" }, ClientFor("miles@example.com"));

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        Assert.Equal("Miles", (await Read("miles@example.com")).UserName);
    }

    [Theory]
    [InlineData("nobody")]
    [InlineData("HELEN")] // the column ignores case; the token's UserId must match exactly
    public async Task Unknown_user_is_401(string userId)
    {
        var response = await Put(new { userName = "X" }, ClientFor(userId));

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        Assert.Equal("Helen", (await Read("helen")).UserName);
    }

    [Fact]
    public async Task PasswordHash_never_appears_in_the_response()
    {
        var text = await (await Put(new { userName = "Renamed" })).Content.ReadAsStringAsync();

        Assert.DoesNotContain("password", text, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("secret-hash", text);
    }
}
