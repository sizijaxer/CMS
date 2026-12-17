using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using CMS.API.Services;
using Dapper;

namespace CMS.API.Tests;

/// <summary>A user with the system default password can only change it, and a password change ends older tokens.</summary>
public class PasswordGateTests(CmsApiFixture fixture) : IClassFixture<CmsApiFixture>, IAsyncLifetime
{
    private const string Default = "Test@1234"; // seeded in SysConfig
    private const string Own = "Own-pass1";
    private const string NewPassword = "New-pass2";

    public async Task InitializeAsync()
    {
        await fixture.ResetDataAsync();
        // olga has the default password from an import (no PasswordUpdatedTime); helen (Admin) has her own.
        await Execute("""
            UPDATE AppUser SET PasswordHash = @own WHERE UserId = N'helen';
            INSERT INTO AppUser (UserId, UserName, IsActive, PasswordHash) VALUES (N'olga', N'Olga', 1, @def);
            INSERT INTO AppUserRole (UserId, RoleId) VALUES (N'olga', N'Admin');
            """, new { own = DefaultPasswordProvider.Hash(Own), def = DefaultPasswordProvider.Hash(Default) });
    }

    public Task DisposeAsync() => Task.CompletedTask;

    private async Task Execute(string sql, object? param = null)
    {
        await using var connection = fixture.Connect();
        await connection.ExecuteAsync(sql, param);
    }

    private HttpClient Client(string? token)
    {
        var client = fixture.CreateClient();
        client.DefaultRequestHeaders.Authorization = token is null ? null : new("Bearer", token);
        return client;
    }

    private async Task<(string Token, bool MustChange)> Login(string userId, string password)
    {
        var response = await Client(null).PostAsJsonAsync("/api/auth/login", new { userId, password });
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return await Profile(response);
    }

    private static async Task<(string Token, bool MustChange)> Profile(HttpResponseMessage response)
    {
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        return (body.GetProperty("accessToken").GetString()!, body.GetProperty("mustChangePassword").GetBoolean());
    }

    private Task<HttpResponseMessage> Change(string token, string current, string newPassword) =>
        Client(token).PostAsJsonAsync("/api/auth/change-password",
            new { currentPassword = current, newPassword, confirmPassword = newPassword });

    private async Task<HttpStatusCode> Me(string token) => (await Client(token).GetAsync("/api/auth/me")).StatusCode;

    private static async Task AssertMustChange(HttpResponseMessage response)
    {
        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("password_change_required", body.GetProperty("code").GetString());
        Assert.Equal(PasswordGate.Message, body.GetProperty("detail").GetString());
    }

    // ---- the lock ----

    [Fact]
    public async Task Login_says_whether_the_password_must_be_changed()
    {
        Assert.True((await Login("olga", Default)).MustChange);
        Assert.False((await Login("helen", Own)).MustChange);
    }

    [Theory]
    [InlineData("GET", "/api/auth/me")]
    [InlineData("PUT", "/api/auth/profile")]
    [InlineData("GET", "/api/menu")]
    [InlineData("GET", "/api/courses")]
    [InlineData("GET", "/api/row-audits?tableName=Course&pkid=1")]
    [InlineData("GET", "/api/app-users")]
    [InlineData("POST", "/api/app-users/helen/reset-password")]
    public async Task Default_password_is_locked_out_of_the_rest_of_the_API(string method, string url)
    {
        var request = new HttpRequestMessage(new HttpMethod(method), url);
        if (method == "PUT")
            request.Content = JsonContent.Create(new { userName = "Changed" });

        await AssertMustChange(await Client((await Login("olga", Default)).Token).SendAsync(request));

        await using var connection = fixture.Connect();
        Assert.Equal("Olga", await connection.ExecuteScalarAsync<string>("SELECT UserName FROM AppUser WHERE UserId = N'olga'"));
        Assert.Equal(DefaultPasswordProvider.Hash(Own),
            await connection.ExecuteScalarAsync<string>("SELECT PasswordHash FROM AppUser WHERE UserId = N'helen'"));
    }

    [Fact]
    public async Task Locked_response_carries_cors_headers()
    {
        var client = Client((await Login("olga", Default)).Token);
        client.DefaultRequestHeaders.Add("Origin", "http://localhost:4200");

        var response = await client.GetAsync("/api/menu");

        await AssertMustChange(response);
        Assert.Equal("http://localhost:4200", response.Headers.GetValues("Access-Control-Allow-Origin").Single());
    }

    [Fact]
    public async Task Changing_the_password_returns_a_token_that_works()
    {
        var response = await Change((await Login("olga", Default)).Token, Default, NewPassword);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var (token, mustChange) = await Profile(response);
        Assert.False(mustChange);
        // With the roles, as from login.
        Assert.Equal(HttpStatusCode.OK, (await Client(token).GetAsync("/api/app-users")).StatusCode);
        Assert.False((await Login("olga", NewPassword)).MustChange);
    }

    [Theory]
    [InlineData("olga", Default)]
    [InlineData("helen", Own)] // also as a voluntary change
    public async Task The_default_password_is_refused_as_the_new_one(string userId, string current)
    {
        var token = (await Login(userId, current)).Token;

        var response = await Change(token, current, Default);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var errors = (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("errors");
        Assert.Equal("新密碼不可與系統預設密碼相同", errors.GetProperty("NewPassword")[0].GetString());
        Assert.Equal(current == Default, (await Login(userId, current)).MustChange);
    }

    [Fact]
    public async Task A_stored_hash_in_uppercase_is_still_the_default_password()
    {
        await Execute("UPDATE AppUser SET PasswordHash = UPPER(PasswordHash) WHERE UserId = N'olga'");

        await AssertMustChange(await Client((await Login("olga", Default)).Token).GetAsync("/api/menu"));
    }

    [Theory]
    [InlineData("""{"symmetricSecurityKey":"test-signing-key-0123456789abcdef"}""")]
    [InlineData("""{"defaultPassword":"","symmetricSecurityKey":"test-signing-key-0123456789abcdef"}""")]
    public async Task Without_a_configured_default_password_nobody_is_locked(string config)
    {
        await Execute("UPDATE SysConfig SET configValue = @config", new { config });

        var (token, mustChange) = await Login("olga", Default);

        Assert.False(mustChange);
        Assert.Equal(HttpStatusCode.OK, await Me(token));
    }

    // ---- older tokens ----

    [Fact]
    public async Task An_Admin_reset_ends_the_users_session_and_the_next_login_must_change_the_password()
    {
        await Execute("UPDATE AppUser SET PasswordHash = @hash WHERE UserId = N'olga'",
            new { hash = DefaultPasswordProvider.Hash(NewPassword) });
        var before = (await Login("olga", NewPassword)).Token;
        Assert.Equal(HttpStatusCode.OK, await Me(before));

        var reset = await Client((await Login("helen", Own)).Token).PostAsync("/api/app-users/olga/reset-password", null);

        Assert.Equal(HttpStatusCode.NoContent, reset.StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, await Me(before));
        var (token, mustChange) = await Login("olga", Default);
        Assert.True(mustChange);
        await AssertMustChange(await Client(token).GetAsync("/api/menu"));
    }

    [Fact]
    public async Task A_token_from_the_default_password_never_unlocks()
    {
        // Someone else signed in with the well-known password before its owner changed it.
        var intruder = (await Login("olga", Default)).Token;

        var owner = await Change((await Login("olga", Default)).Token, Default, NewPassword);

        Assert.Equal(HttpStatusCode.OK, owner.StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, await Me(intruder));
        Assert.Equal(HttpStatusCode.Unauthorized, (await Change(intruder, NewPassword, "Intruder-1")).StatusCode);
    }

    [Fact]
    public async Task A_voluntary_change_ends_the_other_sessions()
    {
        var other = (await Login("helen", Own)).Token;

        var (token, _) = await Profile(await Change((await Login("helen", Own)).Token, Own, NewPassword));

        Assert.Equal(HttpStatusCode.OK, await Me(token));
        Assert.Equal(HttpStatusCode.Unauthorized, await Me(other));
    }

    [Fact]
    public async Task A_token_without_the_password_time_is_401()
    {
        // As issued before this rule: everyone signs in once more after the release.
        var token = new Microsoft.IdentityModel.JsonWebTokens.JsonWebTokenHandler().CreateToken(
            new Microsoft.IdentityModel.Tokens.SecurityTokenDescriptor
            {
                Claims = new Dictionary<string, object> { ["sub"] = "helen", ["name"] = "Helen" },
                Expires = DateTime.UtcNow.AddHours(1),
                SigningCredentials = new(new Microsoft.IdentityModel.Tokens.SymmetricSecurityKey(
                    System.Text.Encoding.UTF8.GetBytes(CmsApiFixture.SigningKey)), "HS256"),
            });

        var response = await Client(token).GetAsync("/api/auth/me");

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        Assert.Contains("Bearer", response.Headers.WwwAuthenticate.ToString());
    }

    [Fact]
    public async Task A_deleted_users_token_is_401()
    {
        var token = (await Login("olga", Default)).Token;
        await Execute("DELETE FROM AppUserRole WHERE UserId = N'olga'; DELETE FROM AppUser WHERE UserId = N'olga'");

        Assert.Equal(HttpStatusCode.Unauthorized, await Me(token));
    }

    [Fact]
    public async Task Login_ignores_an_old_token()
    {
        var old = (await Login("olga", Default)).Token;
        await Change(old, Default, NewPassword);

        var response = await Client(old).PostAsJsonAsync("/api/auth/login", new { userId = "olga", password = NewPassword });

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }
}
