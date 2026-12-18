using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using CMS.API.Models;
using Dapper;

namespace CMS.API.Tests;

public class AppRolesApiTests(CmsApiFixture fixture) : IClassFixture<CmsApiFixture>, IAsyncLifetime
{
    private readonly HttpClient _client = fixture.CreateClient();

    public Task InitializeAsync() => fixture.ResetDataAsync();

    public Task DisposeAsync() => Task.CompletedTask;

    private static AppRoleRequest NewRole(string roleId = "Editor") => new()
    {
        RoleId = roleId,
        RoleName = "編輯",
        PermissionLevel = 50,
        Description = "內容編輯",
        UserIds = ["helen", "miles@example.com"],
    };

    private Task<AppRole?> GetRole(string id) =>
        _client.GetFromJsonAsync<AppRole>($"/api/app-roles/{Uri.EscapeDataString(id)}");

    private static async Task AssertProblem(HttpResponseMessage response, HttpStatusCode status, string text)
    {
        Assert.Equal(status, response.StatusCode);
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Contains(text, body.GetProperty("detail").GetString());
    }

    private async Task<List<string>> StoredUsers(string roleId)
    {
        await using var connection = fixture.Connect();
        return (await connection.QueryAsync<string>(
            "SELECT UserId + '/' + RoleId FROM AppUserRole WHERE RoleId = @roleId ORDER BY UserId", new { roleId })).AsList();
    }

    // ---- list / filter ----

    [Fact]
    public async Task GetAll_returns_roles_ordered_by_id_with_user_count()
    {
        var roles = await _client.GetFromJsonAsync<List<AppRole>>("/api/app-roles");

        Assert.Equal(["Admin", "Guest_1", "User"], roles!.Select(r => r.RoleId));
        Assert.Equal([1, 0, 0], roles!.Select(r => r.UserCount));
        Assert.Equal("系統管理員", roles![0].Description);
    }

    [Theory]
    [InlineData(null, null, "Admin,Guest_1,User")]
    [InlineData("   ", null, "Admin,Guest_1,User")]
    [InlineData("admin", null, "Admin")]          // RoleId, case-insensitive
    [InlineData("strator", null, "Admin")]        // RoleName
    [InlineData("一般", null, "User")]             // Description
    [InlineData("%", null, "Guest_1")]            // wildcards are literals
    [InlineData("_", null, "Guest_1")]
    [InlineData(null, 100, "Guest_1,User")]
    [InlineData("user", 100, "User")]
    [InlineData("admin", 100, "")]
    public async Task Query_filters_by_keyword_and_permission_level(string? keyword, int? level, string expected)
    {
        var response = await _client.PostAsJsonAsync("/api/app-roles/query",
            new AppRoleQuery { Keyword = keyword, PermissionLevel = level });

        response.EnsureSuccessStatusCode();
        var roles = await response.Content.ReadFromJsonAsync<List<AppRole>>();
        Assert.Equal(expected, string.Join(",", roles!.Select(r => r.RoleId)));
    }

    // ---- view ----

    [Fact]
    public async Task Get_returns_role_with_users_and_never_the_password_hash()
    {
        var json = await _client.GetStringAsync("/api/app-roles/Admin");
        var role = await GetRole("Admin");

        Assert.Equal("Administrator", role!.RoleName);
        Assert.Equal(1, role.UserCount);
        Assert.Equal("Helen", Assert.Single(role.Users).UserName);
        Assert.DoesNotContain("secret-hash", json);
    }

    [Fact]
    public async Task Get_unknown_role_returns_404() =>
        await AssertProblem(await _client.GetAsync("/api/app-roles/Nope"), HttpStatusCode.NotFound, "Nope");

    // ---- add ----

    [Fact]
    public async Task Create_persists_role_and_users()
    {
        var response = await _client.PostAsJsonAsync("/api/app-roles", NewRole());

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        Assert.EndsWith("/api/app-roles/Editor", response.Headers.Location!.ToString());
        var created = await response.Content.ReadFromJsonAsync<AppRole>();
        Assert.True(created!.Pkid > 0);

        var saved = await GetRole("Editor");
        Assert.Equal(("編輯", 50, "內容編輯"), (saved!.RoleName, saved.PermissionLevel, saved.Description));
        Assert.Equal(["helen", "miles@example.com"], saved.Users.Select(u => u.UserId));
    }

    [Fact]
    public async Task Create_trims_text_stores_blank_description_as_null_and_ignores_repeated_users()
    {
        var request = NewRole("  Editor ");
        request.Description = "  ";
        request.UserIds = ["helen", "HELEN"];

        (await _client.PostAsJsonAsync("/api/app-roles", request)).EnsureSuccessStatusCode();

        var saved = await GetRole("Editor");
        Assert.Equal("Editor", saved!.RoleId);
        Assert.Null(saved.Description);
        Assert.Single(saved.Users);
    }

    [Theory]
    [InlineData("內容 編輯")]
    [InlineData("a+b%2F?#&c")]
    public async Task Role_id_with_special_characters_round_trips_through_the_url(string roleId)
    {
        (await _client.PostAsJsonAsync("/api/app-roles", NewRole(roleId))).EnsureSuccessStatusCode();

        Assert.Equal(roleId, (await GetRole(roleId))!.RoleId);
    }

    [Fact]
    public async Task Create_duplicate_id_returns_409() =>
        await AssertProblem(
            await _client.PostAsJsonAsync("/api/app-roles", NewRole("admin")), HttpStatusCode.Conflict, "已存在");

    [Fact]
    public async Task Create_with_unknown_user_returns_400_and_rolls_back()
    {
        var request = NewRole();
        request.UserIds = ["helen", "ghost"];

        await AssertProblem(
            await _client.PostAsJsonAsync("/api/app-roles", request), HttpStatusCode.BadRequest, "使用者不存在");
        Assert.Equal(HttpStatusCode.NotFound, (await _client.GetAsync("/api/app-roles/Editor")).StatusCode);
    }

    public static TheoryData<string, object> InvalidRequests => new()
    {
        { "RoleId", new { roleId = " ", roleName = "x", permissionLevel = 1 } },
        { "RoleId", new { roleId = "a/b", roleName = "x", permissionLevel = 1 } },
        { "RoleId", new { roleId = "..", roleName = "x", permissionLevel = 1 } },
        { "RoleId", new { roleId = new string('x', 201), roleName = "x", permissionLevel = 1 } },
        { "RoleName", new { roleId = "x", permissionLevel = 1 } },
        { "PermissionLevel", new { roleId = "x", roleName = "x" } },
        { "Description", new { roleId = "x", roleName = "x", permissionLevel = 1, description = new string('x', 401) } },
    };

    [Theory]
    [MemberData(nameof(InvalidRequests), DisableDiscoveryEnumeration = true)]
    public async Task Create_invalid_request_returns_400_for_the_field(string field, object request)
    {
        var response = await _client.PostAsJsonAsync("/api/app-roles", request);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.True(body.GetProperty("errors").TryGetProperty(field, out _), body.ToString());
    }

    // ---- edit ----

    [Fact]
    public async Task Update_changes_fields_and_replaces_users()
    {
        var before = await GetRole("Admin");
        var request = NewRole("Admin");
        request.UserIds = ["miles@example.com"];

        var response = await _client.PutAsJsonAsync("/api/app-roles", request);

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        var after = await GetRole("Admin");
        Assert.Equal(before!.Pkid, after!.Pkid);
        Assert.Equal(("編輯", 50, "內容編輯"), (after.RoleName, after.PermissionLevel, after.Description));
        Assert.Equal("miles@example.com", Assert.Single(after.Users).UserId);
        Assert.Equal("User", (await GetRole("User"))!.RoleName);
    }

    [Fact]
    public async Task Update_with_unknown_user_returns_400_and_rolls_back()
    {
        var request = NewRole("Admin");
        request.UserIds = ["ghost"];

        await AssertProblem(
            await _client.PutAsJsonAsync("/api/app-roles", request), HttpStatusCode.BadRequest, "使用者不存在");

        var role = await GetRole("Admin");
        Assert.Equal("Administrator", role!.RoleName);
        Assert.Equal("helen", Assert.Single(role.Users).UserId);
    }

    // The login token and the role checks read AppUserRole as it is stored, and compare case-sensitively.
    [Fact]
    public async Task Create_and_update_store_ids_as_their_own_tables_spell_them()
    {
        var request = NewRole("admin");
        request.UserIds = ["HELEN", "Miles@Example.com"];
        Assert.Equal(HttpStatusCode.NoContent, (await _client.PutAsJsonAsync("/api/app-roles", request)).StatusCode);
        Assert.Equal(["helen/Admin", "miles@example.com/Admin"], await StoredUsers("Admin"));

        request = NewRole();
        request.UserIds = ["HELEN"];
        Assert.Equal(HttpStatusCode.Created, (await _client.PostAsJsonAsync("/api/app-roles", request)).StatusCode);
        Assert.Equal(["helen/Editor"], await StoredUsers("Editor"));
    }

    [Fact]
    public async Task Create_and_update_with_a_null_user_return_400_and_save_nothing()
    {
        var request = NewRole();
        request.UserIds = ["helen", null!];
        var create = await _client.PostAsJsonAsync("/api/app-roles", request);
        Assert.Equal(HttpStatusCode.BadRequest, create.StatusCode);
        Assert.Contains("使用者不可為 null", await create.Content.ReadAsStringAsync());
        Assert.Equal(HttpStatusCode.NotFound, (await _client.GetAsync("/api/app-roles/Editor")).StatusCode);

        request = NewRole("Admin");
        request.UserIds = [null!];
        Assert.Equal(HttpStatusCode.BadRequest, (await _client.PutAsJsonAsync("/api/app-roles", request)).StatusCode);
        Assert.Equal(["helen/Admin"], await StoredUsers("Admin"));
    }

    [Fact]
    public async Task Update_unknown_role_returns_404() =>
        await AssertProblem(
            await _client.PutAsJsonAsync("/api/app-roles", NewRole("Nope")), HttpStatusCode.NotFound, "Nope");

    // ---- delete ----

    [Fact]
    public async Task Delete_removes_role_without_users()
    {
        Assert.Equal(HttpStatusCode.NoContent, (await _client.DeleteAsync("/api/app-roles/User")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await _client.DeleteAsync("/api/app-roles/User")).StatusCode);
    }

    [Fact]
    public async Task Delete_role_with_users_returns_409_and_keeps_it()
    {
        await AssertProblem(
            await _client.DeleteAsync("/api/app-roles/Admin"), HttpStatusCode.Conflict, "仍有使用者");
        Assert.NotNull(await GetRole("Admin"));
    }

    // ---- lookups / hosting ----

    [Fact]
    public async Task Lookups_return_slim_lists()
    {
        var roles = await _client.GetFromJsonAsync<List<AppRoleLookup>>("/api/lookups/app-roles");
        var usersJson = await _client.GetStringAsync("/api/lookups/app-users");

        Assert.Equal(["Admin", "Guest_1", "User"], roles!.Select(r => r.RoleId));
        Assert.Contains("miles@example.com", usersJson);
        Assert.DoesNotContain("secret-hash", usersJson);
    }

    [Theory]
    [InlineData("http://localhost:4200", true)]
    [InlineData("http://example.com", false)]
    public async Task Cors_allows_only_localhost(string origin, bool allowed)
    {
        var request = new HttpRequestMessage(HttpMethod.Options, "/api/app-roles");
        request.Headers.Add("Origin", origin);
        request.Headers.Add("Access-Control-Request-Method", "PUT");

        var response = await _client.SendAsync(request);

        Assert.Equal(allowed, response.Headers.Contains("Access-Control-Allow-Origin"));
    }

    [Fact]
    public async Task Swagger_document_lists_the_endpoints() =>
        Assert.Contains("/api/app-roles/query", await _client.GetStringAsync("/swagger/v1/swagger.json"));
}
