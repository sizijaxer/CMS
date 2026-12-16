using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Dapper;

namespace CMS.API.Tests;

/// <summary>
/// /api/menu-authorizations: which role sees which item, over the starting menu of database/menu.sql, where User and
/// Guest_1 have the Course and Home items. The fixture's token names Helen.
/// </summary>
public class MenuAuthorizationsApiTests(CmsApiFixture fixture) : IClassFixture<CmsApiFixture>, IAsyncLifetime
{
    private const string Url = "/api/menu-authorizations";

    private readonly HttpClient _client = fixture.CreateClient();

    public async Task InitializeAsync()
    {
        await fixture.ResetDataAsync();
        await fixture.RunMenuScriptAsync();
    }

    public Task DisposeAsync() => Task.CompletedTask;

    private async Task Execute(string sql)
    {
        await using var connection = fixture.Connect();
        await connection.ExecuteAsync(sql);
    }

    private async Task<List<string>> Strings(string sql)
    {
        await using var connection = fixture.Connect();
        return (await connection.QueryAsync<string>(sql)).AsList();
    }

    /// <summary>Every stored assignment as "role: route".</summary>
    private Task<List<string>> Stored() => Strings("""
        SELECT a.RoleId + N': ' + i.Route FROM AppRoleMenuItem a JOIN MenuItem i ON i.pkid = a.MenuItemPkid
        ORDER BY a.RoleId, i.Route
        """);

    /// <summary>Every audit row as "table user action description", oldest first.</summary>
    private Task<List<string>> Audits() => Strings(
        "SELECT CONCAT(TableName, ' ', UserName, ' ', ActionType, ' ', ActionDesc) FROM RowAudit ORDER BY pkid");

    // ---- GET ----

    [Fact]
    public async Task Get_returns_roles_items_by_group_in_menu_order_and_assignments()
    {
        await Execute("""
            UPDATE MenuGroup SET DisplayOrder = 0 WHERE LabelEn = N'Home';
            UPDATE MenuItem SET DisplayOrder = 0 WHERE Route = N'/courses';
            DELETE FROM AppRoleMenuItem WHERE RoleId = N'Guest_1'
                OR MenuItemPkid NOT IN (SELECT pkid FROM MenuItem WHERE Route = N'/courses');
            """);

        var grid = await _client.GetFromJsonAsync<JsonElement>(Url);

        Assert.Equal(
            ["Admin Administrator True", "Guest_1 100% Guest False", "User User False"],
            grid.GetProperty("roles").EnumerateArray()
                .Select(r => $"{r.GetProperty("roleId")} {r.GetProperty("roleName")} {r.GetProperty("isAdmin")}"));
        Assert.Equal(
            [
                "首頁 Home: /featured-promo-items",
                "系統管理 Admin: /app-roles*, /app-users*, /publish-statuses, /menus*, /menu-authorizations*",
                "課程管理 Course: /courses, /partners, /course-groups",
            ],
            grid.GetProperty("groups").EnumerateArray()
                .Select(g => $"{g.GetProperty("labelZh")} {g.GetProperty("labelEn")}: " + string.Join(", ",
                    g.GetProperty("items").EnumerateArray().Select(i =>
                        i.GetProperty("route").GetString() + (i.GetProperty("adminOnly").GetBoolean() ? "*" : "")))));
        var course = grid.GetProperty("groups")[2].GetProperty("items")[0];
        Assert.Equal("課程 Course", $"{course.GetProperty("labelZh")} {course.GetProperty("labelEn")}");
        var assignment = Assert.Single(grid.GetProperty("assignments").EnumerateArray());
        Assert.Equal("User", assignment.GetProperty("roleId").GetString());
        Assert.Equal(course.GetProperty("pkid").GetInt32(), assignment.GetProperty("menuItemPkid").GetInt32());
    }

    // ---- PUT ----

    /// <summary>PUTs assignments written as "role: route".</summary>
    private async Task<HttpResponseMessage> Save(string[] add, string[] remove)
    {
        await using var connection = fixture.Connect();
        var pkids = (await connection.QueryAsync<(string Route, int Pkid)>("SELECT Route, pkid FROM MenuItem"))
            .ToDictionary(i => i.Route, i => i.Pkid);
        object[] Parse(string[] assignments) => assignments
            .Select(a => a.Split(": "))
            .Select(a => (object)new { roleId = a[0], menuItemPkid = pkids.GetValueOrDefault(a[1], 999999) })
            .ToArray();
        return await _client.PutAsJsonAsync(Url, new { add = Parse(add), remove = Parse(remove) });
    }

    private async Task AssertSaved(string[] add, string[] remove) =>
        Assert.Equal(HttpStatusCode.NoContent, (await Save(add, remove)).StatusCode);

    /// <summary>A 400 with this text, after which nothing has changed.</summary>
    private async Task AssertRefused(HttpResponseMessage response, string text, List<string> before)
    {
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
        var problem = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Contains(text, problem.TryGetProperty("detail", out var detail)
            ? detail.GetString()
            : string.Join("\n", problem.GetProperty("errors").EnumerateObject().SelectMany(
                e => e.Value.EnumerateArray().Select(m => m.GetString()))));
        Assert.Equal(before, await Stored());
        Assert.Empty(await Audits());
    }

    [Fact]
    public async Task Save_applies_only_the_sent_changes_and_audits_each_with_role_and_page()
    {
        await AssertSaved(
            add: ["User: /publish-statuses", "Guest_1: /publish-statuses"],
            remove: ["User: /courses"]);

        Assert.Equal(
            [
                "Guest_1: /course-groups", "Guest_1: /courses", "Guest_1: /featured-promo-items", "Guest_1: /partners",
                "Guest_1: /publish-statuses",
                "User: /course-groups", "User: /featured-promo-items", "User: /partners", "User: /publish-statuses",
            ],
            await Stored());
        Assert.Equal(
            [
                "AppRoleMenuItem Helen Delete User: /courses",
                "AppRoleMenuItem Helen Insert Guest_1: /publish-statuses",
                "AppRoleMenuItem Helen Insert User: /publish-statuses",
            ],
            (await Audits()).Order(StringComparer.Ordinal));
    }

    [Fact]
    public async Task Audit_rows_carry_the_assignments_pkid()
    {
        var removed = await Strings("""
            SELECT CAST(a.pkid AS varchar(20)) FROM AppRoleMenuItem a JOIN MenuItem i ON i.pkid = a.MenuItemPkid
            WHERE a.RoleId = N'User' AND i.Route = N'/courses'
            """);

        await AssertSaved(add: ["User: /publish-statuses"], remove: ["User: /courses"]);

        var added = await Strings("SELECT CAST(MAX(pkid) AS varchar(20)) FROM AppRoleMenuItem");
        Assert.Equal(removed, await Strings("SELECT PrimaryKeyValues FROM RowAudit WHERE ActionType = 'Delete'"));
        Assert.Equal(added, await Strings("SELECT PrimaryKeyValues FROM RowAudit WHERE ActionType = 'Insert'"));
    }

    [Fact]
    public async Task Adding_an_existing_or_removing_a_missing_assignment_changes_nothing()
    {
        var before = await Stored();

        await AssertSaved(add: ["User: /courses"], remove: ["User: /publish-statuses"]);
        await AssertSaved([], []);

        Assert.Equal(before, await Stored());
        Assert.Empty(await Audits());
    }

    [Fact]
    public async Task Repeated_assignments_and_role_ids_in_another_case_are_one_assignment()
    {
        await AssertSaved(
            add: ["User: /publish-statuses", "user: /publish-statuses", "USER: /courses"],
            remove: ["guest_1: /courses", "Guest_1: /courses"]);

        Assert.Equal(
            ["AppRoleMenuItem Helen Delete Guest_1: /courses", "AppRoleMenuItem Helen Insert User: /publish-statuses"],
            (await Audits()).Order(StringComparer.Ordinal));
        Assert.Contains("User: /publish-statuses", await Stored());
    }

    [Theory]
    [InlineData("Admin: /courses", "Admin")]
    [InlineData("admin: /courses", "Admin")]
    [InlineData("User: /app-roles", "角色 AppRole")]
    [InlineData("User: /app-users", "使用者 AppUser")]
    [InlineData("User: /menu-authorizations", "選單權限 Menu Authorization")]
    [InlineData("Nobody: /courses", "角色「Nobody」不存在")]
    [InlineData("User: /nowhere", "選單項目")]
    public async Task Refused_assignment_is_400_and_saves_none_of_the_changes(string refused, string text)
    {
        var before = await Stored();

        await AssertRefused(
            await Save(add: ["Guest_1: /publish-statuses", refused], remove: ["User: /courses"]), text, before);
    }

    [Theory]
    [InlineData("Nobody: /courses")]
    [InlineData("User: /nowhere")]
    public async Task Removing_from_a_role_or_item_that_is_gone_does_not_stop_the_other_changes(string gone)
    {
        await AssertSaved(add: ["User: /publish-statuses"], remove: [gone, "User: /courses"]);

        Assert.Equal(
            ["AppRoleMenuItem Helen Delete User: /courses", "AppRoleMenuItem Helen Insert User: /publish-statuses"],
            (await Audits()).Order(StringComparer.Ordinal));
    }

    [Fact]
    public async Task A_save_that_fails_halfway_leaves_no_change_and_no_audit_row()
    {
        var before = await Stored();
        await Execute("""
            CREATE TRIGGER FailInsert ON AppRoleMenuItem AFTER INSERT AS
            IF EXISTS (SELECT 1 FROM inserted WHERE RoleId = N'User') THROW 50000, 'test failure', 1;
            """);
        try
        {
            var response = await Save(
                add: ["Guest_1: /publish-statuses", "User: /publish-statuses"], remove: ["User: /courses"]);
            Assert.Equal(HttpStatusCode.InternalServerError, response.StatusCode);
        }
        finally
        {
            await Execute("DROP TRIGGER FailInsert");
        }

        Assert.Equal(before, await Stored());
        Assert.Empty(await Audits());
    }

    [Fact]
    public async Task Same_assignment_to_add_and_to_remove_is_400()
    {
        var before = await Stored();

        await AssertRefused(await Save(add: ["User: /courses"], remove: ["user: /courses"]), "同時", before);
    }

    [Theory]
    [InlineData("""{"add":null,"remove":[]}""")]
    [InlineData("""{"add":[null],"remove":[]}""")]
    [InlineData("""{"add":[{"menuItemPkid":1}],"remove":[]}""")]
    [InlineData("""{"add":[{"roleId":null,"menuItemPkid":1}],"remove":[]}""")]
    [InlineData("""{"add":[],"remove":[{"roleId":"User"}]}""")]
    public async Task Malformed_request_is_400(string json)
    {
        var response = await _client.PutAsync(
            Url, new StringContent(json, System.Text.Encoding.UTF8, "application/json"));

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Empty(await Audits());
    }

    [Fact]
    public async Task A_stray_assignment_of_an_Admin_only_page_can_be_removed()
    {
        // Such rows only come from outside the API, and have no effect on the menu.
        await Execute("""
            INSERT INTO AppRoleMenuItem (RoleId, MenuItemPkid)
            SELECT N'User', pkid FROM MenuItem WHERE Route = N'/app-roles'
            """);

        await AssertSaved(add: [], remove: ["User: /app-roles"]);

        Assert.DoesNotContain("User: /app-roles", await Stored());
    }

    [Fact]
    public async Task Concurrent_saves_of_overlapping_changes_all_succeed_and_audit_each_change_once()
    {
        string[] one = ["User: /publish-statuses", "Guest_1: /publish-statuses"];
        string[] two = ["User: /courses", "Guest_1: /courses"];

        for (var round = 0; round < 5; round++)
        {
            await Task.WhenAll(Enumerable.Range(0, 8).Select(i => i % 2 == 0
                ? AssertSaved(add: one, remove: two)
                : AssertSaved(add: [.. one.Reverse()], remove: [.. two.Reverse()])));
            Assert.Equal(4, (await Audits()).Count);
            await AssertSaved(add: two, remove: one);
            await Execute("DELETE FROM RowAudit");
        }
    }

    [Fact]
    public async Task Saving_while_the_role_is_deleted_is_saved_or_refused_never_a_500()
    {
        for (var round = 0; round < 10; round++)
        {
            await Execute($"INSERT INTO AppRole (RoleId, RoleName, PermissionLevel) VALUES (N'Temp{round}', N'Temp', 100)");

            var save = Save(add: [$"Temp{round}: /courses", $"Temp{round}: /partners"], remove: []);
            var delete = _client.DeleteAsync($"/api/app-roles/Temp{round}");

            Assert.Contains((await save).StatusCode, new[] { HttpStatusCode.NoContent, HttpStatusCode.BadRequest });
            Assert.Equal(HttpStatusCode.NoContent, (await delete).StatusCode);
        }

        Assert.DoesNotContain(await Stored(), a => a.StartsWith("Temp"));
    }

    [Fact]
    public async Task Other_roles_get_403_and_save_nothing()
    {
        var before = await Stored();
        _client.DefaultRequestHeaders.Authorization = new("Bearer", CmsApiFixture.CreateToken(roles: "User"));

        Assert.Equal(
            HttpStatusCode.Forbidden, (await Save(add: ["User: /publish-statuses"], remove: [])).StatusCode);

        Assert.Equal(before, await Stored());
    }

    [Fact]
    public async Task A_saved_change_shows_in_the_users_next_menu()
    {
        await Execute("""
            INSERT INTO AppUser (UserId, UserName, IsActive, PasswordHash) VALUES (N'olga', N'Olga', 1, N'secret-hash');
            INSERT INTO AppUserRole (UserId, RoleId) VALUES (N'olga', N'User');
            """);
        var olga = fixture.CreateClient();
        olga.DefaultRequestHeaders.Authorization =
            new("Bearer", CmsApiFixture.CreateToken(userId: "olga", roles: "User"));
        Assert.DoesNotContain("/publish-statuses", await olga.GetStringAsync("/api/menu"));

        await AssertSaved(add: ["User: /publish-statuses"], remove: []);

        Assert.Contains("/publish-statuses", await olga.GetStringAsync("/api/menu"));
    }

    // ---- deleting a role ----

    [Fact]
    public async Task Deleting_a_role_removes_and_audits_its_assignments()
    {
        Assert.Equal(HttpStatusCode.NoContent, (await _client.DeleteAsync("/api/app-roles/user")).StatusCode);

        Assert.All(await Stored(), a => Assert.StartsWith("Guest_1: ", a));
        Assert.Equal(4, (await Stored()).Count);
        Assert.Equal(
            [
                "AppRole Helen Delete User",
                "AppRoleMenuItem Helen Delete User: /course-groups",
                "AppRoleMenuItem Helen Delete User: /courses",
                "AppRoleMenuItem Helen Delete User: /featured-promo-items",
                "AppRoleMenuItem Helen Delete User: /partners",
            ],
            (await Audits()).Order(StringComparer.Ordinal));
    }

    [Fact]
    public async Task A_role_with_users_is_not_deleted_and_keeps_its_assignments()
    {
        await Execute("INSERT INTO AppUserRole (UserId, RoleId) VALUES (N'helen', N'User')");
        var before = await Stored();

        Assert.Equal(HttpStatusCode.Conflict, (await _client.DeleteAsync("/api/app-roles/User")).StatusCode);

        Assert.Equal(before, await Stored());
        Assert.Empty(await Audits());
    }
}
