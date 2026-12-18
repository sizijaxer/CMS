using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using CMS.API.Models;
using CMS.API.Services;
using Dapper;

namespace CMS.API.Tests;

public class AppUsersApiTests(CmsApiFixture fixture) : IClassFixture<CmsApiFixture>, IAsyncLifetime
{
    private readonly HttpClient _client = fixture.CreateClient();

    private const string DefaultPassword = "Test@1234";

    public Task InitializeAsync() => fixture.ResetDataAsync();

    public Task DisposeAsync() => Task.CompletedTask;

    private static AppUserRequest NewUser(string userId = "nora") => new()
    {
        UserId = userId,
        UserName = "Nora",
        IsActive = true,
        RoleIds = ["Admin", "User"],
    };

    private Task<AppUser?> GetUser(string id) =>
        _client.GetFromJsonAsync<AppUser>($"/api/app-users/{Uri.EscapeDataString(id)}");

    private static async Task AssertProblem(HttpResponseMessage response, HttpStatusCode status, string text)
    {
        Assert.Equal(status, response.StatusCode);
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Contains(text, body.GetProperty("detail").GetString());
    }

    private async Task<(string Hash, DateTime? Time)> ReadPassword(string userId)
    {
        await using var connection = fixture.Connect();
        var row = await connection.QuerySingleAsync<(string Hash, DateTime? Time)>(
            "SELECT PasswordHash AS Hash, PasswordUpdatedTime AS Time FROM AppUser WHERE UserId = @userId",
            new { userId });
        return row;
    }

    private async Task SetConfig(string? value)
    {
        await using var connection = fixture.Connect();
        await connection.ExecuteAsync("DELETE FROM SysConfig");
        if (value is not null)
            await connection.ExecuteAsync(
                "INSERT INTO SysConfig (configKey, configValue) VALUES (N'appConfig', @value)", new { value });
    }

    private async Task<List<string>> StoredRoles(string userId)
    {
        await using var connection = fixture.Connect();
        return (await connection.QueryAsync<string>(
            "SELECT UserId + '/' + RoleId FROM AppUserRole WHERE UserId = @userId ORDER BY RoleId", new { userId })).AsList();
    }

    private async Task<int> UserCount()
    {
        await using var connection = fixture.Connect();
        return await connection.ExecuteScalarAsync<int>("SELECT COUNT(*) FROM AppUser");
    }

    // ---- list / filter ----

    [Fact]
    public async Task GetAll_returns_users_ordered_by_id_with_roles()
    {
        var users = await _client.GetFromJsonAsync<List<AppUser>>("/api/app-users");

        Assert.Equal(["helen", "miles@example.com"], users!.Select(u => u.UserId));
        Assert.Equal(["Admin"], users![0].Roles.Select(r => r.RoleId));
        Assert.Equal("Administrator", users[0].Roles[0].RoleName);
        Assert.Empty(users[1].Roles);
        Assert.False(users[1].IsActive);
    }

    [Theory]
    [InlineData(null, null, null, "helen,miles@example.com")]
    [InlineData("   ", null, null, "helen,miles@example.com")]
    [InlineData("HELEN", null, null, "helen")]            // UserId, case-insensitive
    [InlineData("iles", null, null, "miles@example.com")] // UserName
    [InlineData("example.com", null, null, "miles@example.com")]
    [InlineData("%", null, null, "")]                     // wildcards are literals
    [InlineData("_", null, null, "")]
    [InlineData(null, true, null, "helen")]
    [InlineData(null, false, null, "miles@example.com")]
    [InlineData(null, null, "Admin", "helen")]
    [InlineData(null, null, "User", "")]
    [InlineData("miles", true, null, "")]
    public async Task Query_filters_by_keyword_active_and_role(string? keyword, bool? isActive, string? roleId, string expected)
    {
        var response = await _client.PostAsJsonAsync("/api/app-users/query",
            new AppUserQuery { Keyword = keyword, IsActive = isActive, RoleId = roleId });

        response.EnsureSuccessStatusCode();
        var users = await response.Content.ReadFromJsonAsync<List<AppUser>>();
        Assert.Equal(expected, string.Join(",", users!.Select(u => u.UserId)));
    }

    // ---- view ----

    [Fact]
    public async Task Get_returns_user_with_roles()
    {
        var user = await GetUser("helen");

        Assert.Equal("Helen", user!.UserName);
        Assert.True(user.IsActive);
        Assert.Equal("Admin", Assert.Single(user.Roles).RoleId);
    }

    [Fact]
    public async Task Get_unknown_user_is_404()
    {
        var response = await _client.GetAsync("/api/app-users/nobody");

        await AssertProblem(response, HttpStatusCode.NotFound, "找不到使用者「nobody」");
    }

    [Fact]
    public async Task No_response_ever_contains_the_password_hash()
    {
        await _client.PostAsJsonAsync("/api/app-users", NewUser());
        var expectedHash = DefaultPasswordProvider.Hash(DefaultPassword);

        var bodies = new List<string>
        {
            await _client.GetStringAsync("/api/app-users"),
            await _client.GetStringAsync("/api/app-users/helen"),
            await _client.GetStringAsync("/api/app-users/nora"),
            await _client.GetStringAsync("/api/lookups/app-users"),
            await _client.GetStringAsync("/api/app-roles/Admin"),
            await (await _client.PostAsJsonAsync("/api/app-users/query", new AppUserQuery())).Content.ReadAsStringAsync(),
            await (await _client.PostAsJsonAsync("/api/app-users", NewUser("nora2"))).Content.ReadAsStringAsync(),
        };

        foreach (var body in bodies)
        {
            Assert.DoesNotContain("passwordHash", body, StringComparison.OrdinalIgnoreCase);
            Assert.DoesNotContain("secret-hash", body);
            Assert.DoesNotContain(expectedHash, body);
            Assert.DoesNotContain(DefaultPassword, body);
        }
    }

    // ---- create ----

    [Fact]
    public async Task Create_stores_the_sha256_of_the_default_password_from_SysConfig()
    {
        var response = await _client.PostAsJsonAsync("/api/app-users", NewUser());

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var created = await response.Content.ReadFromJsonAsync<AppUser>();
        Assert.Equal("nora", created!.UserId);
        Assert.Equal(["Admin", "User"], created.Roles.Select(r => r.RoleId).Order());

        var (hash, time) = await ReadPassword("nora");
        // SHA-256 of "Test@1234", lowercase hex, computed independently of the API code.
        Assert.Equal(
            Convert.ToHexString(System.Security.Cryptography.SHA256.HashData("Test@1234"u8)).ToLowerInvariant(),
            hash);
        Assert.Equal(64, hash.Length);
        Assert.InRange(time!.Value, DateTime.Now.AddMinutes(-5), DateTime.Now.AddMinutes(5));
        Assert.Equal(time, created.PasswordUpdatedTime);
    }

    [Fact]
    public async Task Create_uses_the_current_default_password_and_ignores_case_of_the_property_name()
    {
        await SetConfig("""{"other":1,"DefaultPassword":"Другой пароль 密碼"}""");

        var response = await _client.PostAsJsonAsync("/api/app-users", NewUser());

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        Assert.Equal(DefaultPasswordProvider.Hash("Другой пароль 密碼"), (await ReadPassword("nora")).Hash);
    }

    [Fact]
    public async Task Create_trims_and_saves_without_roles()
    {
        var response = await _client.PostAsJsonAsync("/api/app-users",
            new AppUserRequest { UserId = "  bob  ", UserName = "  Bob  ", IsActive = false });

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var user = await GetUser("bob");
        Assert.Equal("Bob", user!.UserName);
        Assert.False(user.IsActive);
        Assert.Empty(user.Roles);
    }

    [Fact]
    public async Task Create_removes_duplicate_roles()
    {
        var request = NewUser();
        request.RoleIds = ["Admin", "admin", "Admin"];

        Assert.Equal(HttpStatusCode.Created, (await _client.PostAsJsonAsync("/api/app-users", request)).StatusCode);
        Assert.Equal(["Admin"], (await GetUser("nora"))!.Roles.Select(r => r.RoleId));
    }

    [Fact]
    public async Task Create_duplicate_user_id_is_409()
    {
        var response = await _client.PostAsJsonAsync("/api/app-users", NewUser("helen"));

        await AssertProblem(response, HttpStatusCode.Conflict, "使用者帳號「helen」已存在");
    }

    [Fact]
    public async Task Create_ignores_a_password_hash_sent_by_the_client()
    {
        var response = await _client.PostAsJsonAsync("/api/app-users", new
        {
            userId = "nora", userName = "Nora", isActive = true, roleIds = Array.Empty<string>(),
            passwordHash = "attacker-chosen",
        });

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        Assert.Equal(DefaultPasswordProvider.Hash(DefaultPassword), (await ReadPassword("nora")).Hash);
    }

    [Fact]
    public async Task Create_with_unknown_role_is_400_and_saves_nothing()
    {
        var request = NewUser();
        request.RoleIds = ["Admin", "Nope"];

        var response = await _client.PostAsJsonAsync("/api/app-users", request);

        await AssertProblem(response, HttpStatusCode.BadRequest, "所選的角色不存在");
        Assert.Equal(2, await UserCount());
    }

    public static TheoryData<string, string?, bool?, string> InvalidRequests => new()
    {
        { "使用者帳號為必填", "", true, "Nora" },
        { "使用者帳號為必填", "   ", true, "Nora" },
        { "使用者帳號不可包含 /", "a/b", true, "Nora" },
        { "使用者帳號不可包含 /", "..", true, "Nora" },
        { "使用者帳號不可超過 200 字", new string('a', 201), true, "Nora" },
        { "使用者名稱為必填", "nora", true, "" },
        { "使用者名稱為必填", "nora", true, "   " },
        { "使用者名稱不可超過 200 字", "nora", true, new string('n', 201) },
        { "啟用狀態為必填", "nora", null, "Nora" },
    };

    [Theory]
    [MemberData(nameof(InvalidRequests))]
    public async Task Create_and_update_reject_invalid_fields(string message, string? userId, bool? isActive, string userName)
    {
        var request = new AppUserRequest { UserId = userId!, UserName = userName, IsActive = isActive };

        var create = await _client.PostAsJsonAsync("/api/app-users", request);
        Assert.Equal(HttpStatusCode.BadRequest, create.StatusCode);
        Assert.Contains(message, await create.Content.ReadAsStringAsync());

        var update = await _client.PutAsJsonAsync("/api/app-users", request);
        Assert.Equal(HttpStatusCode.BadRequest, update.StatusCode);
        Assert.Equal(2, await UserCount());
    }

    [Fact]
    public async Task Create_without_a_default_password_in_SysConfig_is_500_and_saves_nothing()
    {
        foreach (var config in new string?[] { null, "", "not json", "[]", "{}", """{"defaultPassword":""}""", """{"defaultPassword":5}""" })
        {
            await SetConfig(config);

            var response = await _client.PostAsJsonAsync("/api/app-users", NewUser());

            await AssertProblem(response, HttpStatusCode.InternalServerError, "系統設定 appConfig 缺少預設密碼");
            Assert.Equal(2, await UserCount());
        }
    }

    // ---- update ----

    [Fact]
    public async Task Update_changes_name_active_and_roles_but_never_the_password()
    {
        var before = await ReadPassword("helen");

        var response = await _client.PutAsJsonAsync("/api/app-users", new AppUserRequest
        {
            UserId = "helen", UserName = " Helen Wu ", IsActive = false, RoleIds = ["User"],
        });

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        var user = await GetUser("helen");
        Assert.Equal("Helen Wu", user!.UserName);
        Assert.False(user.IsActive);
        Assert.Equal(["User"], user.Roles.Select(r => r.RoleId));
        Assert.Equal(before, await ReadPassword("helen"));
        Assert.Equal("secret-hash", before.Hash);
    }

    [Fact]
    public async Task Update_ignores_a_password_hash_sent_by_the_client()
    {
        var response = await _client.PutAsJsonAsync("/api/app-users", new
        {
            userId = "helen", userName = "Helen", isActive = true, roleIds = Array.Empty<string>(),
            passwordHash = "attacker-chosen", passwordUpdatedTime = "2000-01-01T00:00:00",
        });

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        Assert.Equal("secret-hash", (await ReadPassword("helen")).Hash);
    }

    [Fact]
    public async Task Update_can_clear_roles()
    {
        var request = NewUser("helen");
        request.RoleIds = [];

        Assert.Equal(HttpStatusCode.NoContent, (await _client.PutAsJsonAsync("/api/app-users", request)).StatusCode);
        Assert.Empty((await GetUser("helen"))!.Roles);
    }

    [Fact]
    public async Task Update_unknown_user_is_404()
    {
        var response = await _client.PutAsJsonAsync("/api/app-users", NewUser("nobody"));

        await AssertProblem(response, HttpStatusCode.NotFound, "找不到使用者「nobody」");
    }

    [Fact]
    public async Task Update_with_unknown_role_is_400_and_keeps_the_existing_roles()
    {
        var request = NewUser("helen");
        request.RoleIds = ["Nope"];

        var response = await _client.PutAsJsonAsync("/api/app-users", request);

        await AssertProblem(response, HttpStatusCode.BadRequest, "所選的角色不存在");
        Assert.Equal(["Admin"], (await GetUser("helen"))!.Roles.Select(r => r.RoleId));
    }

    // The login token and the role checks read AppUserRole as it is stored, and compare case-sensitively.
    [Fact]
    public async Task Create_and_update_store_ids_as_their_own_tables_spell_them()
    {
        var request = NewUser();
        request.RoleIds = ["admin", "USER"];
        Assert.Equal(HttpStatusCode.Created, (await _client.PostAsJsonAsync("/api/app-users", request)).StatusCode);
        Assert.Equal(["nora/Admin", "nora/User"], await StoredRoles("nora"));

        request = NewUser("HELEN");
        request.RoleIds = ["user"];
        Assert.Equal(HttpStatusCode.NoContent, (await _client.PutAsJsonAsync("/api/app-users", request)).StatusCode);
        Assert.Equal(["helen/User"], await StoredRoles("helen"));
    }

    [Fact]
    public async Task Create_and_update_with_a_null_role_are_400_and_save_nothing()
    {
        var request = NewUser();
        request.RoleIds = ["Admin", null!];
        var create = await _client.PostAsJsonAsync("/api/app-users", request);
        Assert.Equal(HttpStatusCode.BadRequest, create.StatusCode);
        Assert.Contains("角色不可為 null", await create.Content.ReadAsStringAsync());
        Assert.Equal(2, await UserCount());

        request = NewUser("helen");
        request.RoleIds = [null!];
        Assert.Equal(HttpStatusCode.BadRequest, (await _client.PutAsJsonAsync("/api/app-users", request)).StatusCode);
        Assert.Equal(["helen/Admin"], await StoredRoles("helen"));
    }

    // ---- delete ----

    [Fact]
    public async Task Delete_removes_a_user_without_roles()
    {
        var response = await _client.DeleteAsync("/api/app-users/miles@example.com");

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await _client.GetAsync("/api/app-users/miles@example.com")).StatusCode);
    }

    [Fact]
    public async Task Delete_user_with_roles_is_409_and_keeps_the_user()
    {
        var response = await _client.DeleteAsync("/api/app-users/helen");

        await AssertProblem(response, HttpStatusCode.Conflict, "使用者「helen」仍有角色或 token 用量紀錄，無法刪除");
        Assert.NotNull(await GetUser("helen"));
    }

    [Fact]
    public async Task Delete_unknown_user_is_404()
    {
        var response = await _client.DeleteAsync("/api/app-users/nobody");

        await AssertProblem(response, HttpStatusCode.NotFound, "找不到使用者「nobody」");
    }

    // ---- reset password ----

    [Fact]
    public async Task ResetPassword_sets_the_default_hash_and_time()
    {
        // Not helen: resetting the caller's own password ends their token.
        var response = await _client.PostAsync("/api/app-users/miles@example.com/reset-password", null);

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        var (hash, time) = await ReadPassword("miles@example.com");
        Assert.Equal(DefaultPasswordProvider.Hash(DefaultPassword), hash);
        Assert.InRange(time!.Value, DateTime.Now.AddMinutes(-5), DateTime.Now.AddMinutes(5));
        Assert.Equal("Miles", (await GetUser("miles@example.com"))!.UserName);
    }

    [Fact]
    public async Task ResetPassword_unknown_user_is_404()
    {
        var response = await _client.PostAsync("/api/app-users/nobody/reset-password", null);

        await AssertProblem(response, HttpStatusCode.NotFound, "找不到使用者「nobody」");
    }

    [Fact]
    public async Task ResetPassword_without_a_default_password_is_500_and_keeps_the_hash()
    {
        await SetConfig("{}");

        var response = await _client.PostAsync("/api/app-users/helen/reset-password", null);

        await AssertProblem(response, HttpStatusCode.InternalServerError, "無法重設密碼");
        Assert.Equal("secret-hash", (await ReadPassword("helen")).Hash);
    }

    private HttpClient ClientWith(params string[] roles)
    {
        var client = fixture.CreateClient();
        client.DefaultRequestHeaders.Authorization = new("Bearer", CmsApiFixture.CreateToken(roles: roles));
        return client;
    }

    private static readonly DateTime LongAgo = new(2020, 1, 1);

    /// <summary>For miles only: helen's token is for her password as seeded.</summary>
    private async Task SetPasswordTime(DateTime time)
    {
        await using var connection = fixture.Connect();
        await connection.ExecuteAsync("UPDATE AppUser SET PasswordUpdatedTime = @time WHERE UserId = N'miles@example.com'", new { time });
    }

    [Theory]
    [InlineData("User")]
    [InlineData("admin")]          // role names are case-sensitive
    [InlineData("Guest_1", "User")]
    public async Task ResetPassword_by_a_non_Admin_is_403_and_changes_nothing(params string[] roles)
    {
        await SetPasswordTime(LongAgo);

        var response = await ClientWith(roles).PostAsync("/api/app-users/miles@example.com/reset-password", null);

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
        Assert.Equal(("secret-hash", (DateTime?)LongAgo), await ReadPassword("miles@example.com"));
    }

    [Fact]
    public async Task ResetPassword_with_no_role_claim_is_403()
    {
        var client = fixture.CreateClient();
        // CreateToken always adds a role; a token like login issues for a user with no roles has none.
        client.DefaultRequestHeaders.Authorization = new("Bearer", new Microsoft.IdentityModel.JsonWebTokens.JsonWebTokenHandler()
            .CreateToken(new Microsoft.IdentityModel.Tokens.SecurityTokenDescriptor
            {
                Claims = new Dictionary<string, object> { ["sub"] = "helen", ["name"] = "Helen", ["pwd_time"] = "0" },
                Expires = DateTime.UtcNow.AddHours(1),
                SigningCredentials = new(new Microsoft.IdentityModel.Tokens.SymmetricSecurityKey(
                    System.Text.Encoding.UTF8.GetBytes(CmsApiFixture.SigningKey)), "HS256"),
            }));

        var response = await client.PostAsync("/api/app-users/helen/reset-password", null);

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
        Assert.Equal("secret-hash", (await ReadPassword("helen")).Hash);
    }

    [Fact]
    public async Task ResetPassword_without_a_token_is_401()
    {
        var client = fixture.CreateClient();
        client.DefaultRequestHeaders.Authorization = null;

        var response = await client.PostAsync("/api/app-users/helen/reset-password", null);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        Assert.Equal("secret-hash", (await ReadPassword("helen")).Hash);
    }

    [Fact]
    public async Task ResetPassword_by_an_Admin_uses_the_default_password_read_from_SysConfig_now()
    {
        // Changed after start-up: the API must read it per request, not cache or hard-code it.
        await SetConfig("""{"defaultPassword":"Changed#2026","symmetricSecurityKey":"test-signing-key-0123456789abcdef"}""");
        await SetPasswordTime(LongAgo);
        var before = DateTime.Now;

        var response = await ClientWith("User", "Admin").PostAsync("/api/app-users/miles@example.com/reset-password", null);

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        var (hash, time) = await ReadPassword("miles@example.com");
        Assert.Equal(DefaultPasswordProvider.Hash("Changed#2026"), hash);
        Assert.InRange(time!.Value, before.AddSeconds(-5), DateTime.Now.AddSeconds(5));
        // Only the target user.
        Assert.Equal(("secret-hash", (DateTime?)null), await ReadPassword("helen"));
    }

    [Fact]
    public async Task ResetPassword_returns_no_password_or_hash()
    {
        var hash = DefaultPasswordProvider.Hash(DefaultPassword);
        var responses = new[]
        {
            await _client.PostAsync("/api/app-users/helen/reset-password", null),
            await _client.PostAsync("/api/app-users/nobody/reset-password", null),
            await ClientWith("User").PostAsync("/api/app-users/helen/reset-password", null),
        };

        foreach (var response in responses)
        {
            var text = await response.Content.ReadAsStringAsync();
            Assert.DoesNotContain(DefaultPassword, text);
            Assert.DoesNotContain(hash, text, StringComparison.OrdinalIgnoreCase);
            Assert.DoesNotContain("password", text.Replace("reset-password", ""), StringComparison.OrdinalIgnoreCase);
        }
        Assert.Equal("", await responses[0].Content.ReadAsStringAsync());
    }
}
