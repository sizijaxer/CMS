using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Dapper;

namespace CMS.API.Tests;

/// <summary>GET /api/menu: the signed-in user's sidebar, over the starting menu of database/menu.sql.</summary>
public class MenuApiTests(CmsApiFixture fixture) : IClassFixture<CmsApiFixture>, IAsyncLifetime
{
    public async Task InitializeAsync()
    {
        await fixture.ResetDataAsync();
        await fixture.RunMenuScriptAsync();
    }

    public Task DisposeAsync() => Task.CompletedTask;

    private async Task<HttpResponseMessage> Get(string userId, params string[] tokenRoles)
    {
        var client = fixture.CreateClient();
        client.DefaultRequestHeaders.Authorization =
            new("Bearer", CmsApiFixture.CreateToken(userId: userId, roles: tokenRoles));
        return await client.GetAsync("/api/menu");
    }

    /// <summary>One line per group: "labelZh labelEn: route, route".</summary>
    private async Task<string[]> Menu(string userId, params string[] tokenRoles)
    {
        var response = await Get(userId, tokenRoles);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var menu = await response.Content.ReadFromJsonAsync<JsonElement>();
        return menu.GetProperty("groups").EnumerateArray()
            .Select(g => $"{g.GetProperty("labelZh")} {g.GetProperty("labelEn")}: " + string.Join(", ",
                g.GetProperty("items").EnumerateArray().Select(i => i.GetProperty("route").GetString())))
            .ToArray();
    }

    private async Task Execute(string sql)
    {
        await using var connection = fixture.Connect();
        await connection.ExecuteAsync(sql);
    }

    [Fact]
    public async Task Admin_gets_the_whole_starting_menu()
    {
        Assert.Equal(
            [
                "系統管理 Admin: /app-roles, /app-users, /publish-statuses, /menus, /menu-authorizations",
                "課程管理 Course: /partners, /course-groups, /courses",
                "首頁 Home: /featured-promo-items",
            ],
            await Menu("helen"));
    }

    [Fact]
    public async Task Items_carry_both_labels_and_the_icon()
    {
        var menu = await (await Get("helen")).Content.ReadFromJsonAsync<JsonElement>();

        Assert.True(menu.GetProperty("isAdmin").GetBoolean());
        var item = menu.GetProperty("groups")[1].GetProperty("items")[2];
        Assert.Equal("課程", item.GetProperty("labelZh").GetString());
        Assert.Equal("Course", item.GetProperty("labelEn").GetString());
        Assert.Equal("pi-book", item.GetProperty("icon").GetString());
    }

    /// <summary>An active user, olga, with exactly these roles in the database.</summary>
    private async Task AddOlga(params string[] roleIds)
    {
        await using var connection = fixture.Connect();
        await connection.ExecuteAsync(
            "INSERT INTO AppUser (UserId, UserName, IsActive, PasswordHash) VALUES (N'olga', N'Olga', 1, N'secret-hash')");
        await connection.ExecuteAsync("INSERT INTO AppUserRole (UserId, RoleId) VALUES (N'olga', @roleId)",
            roleIds.Select(roleId => new { roleId }));
    }

    private async Task Assign(string roleId, params string[] routes)
    {
        await using var connection = fixture.Connect();
        await connection.ExecuteAsync("""
            INSERT INTO AppRoleMenuItem (RoleId, MenuItemPkid) SELECT @roleId, pkid FROM MenuItem WHERE Route = @route
            """, routes.Select(route => new { roleId, route }));
    }

    [Fact]
    public async Task Existing_roles_start_with_the_Course_and_Home_items()
    {
        await AddOlga("User");

        Assert.Equal(
            ["課程管理 Course: /partners, /course-groups, /courses", "首頁 Home: /featured-promo-items"],
            await Menu("olga", "User"));
        var menu = await (await Get("olga", "User")).Content.ReadFromJsonAsync<JsonElement>();
        Assert.False(menu.GetProperty("isAdmin").GetBoolean());
    }

    [Fact]
    public async Task Script_assigns_four_items_to_each_existing_role_but_Admin_and_none_to_later_roles()
    {
        await Execute("INSERT INTO AppRole (RoleId, RoleName, PermissionLevel) VALUES (N'Later', N'Later', 100)");

        await fixture.RunMenuScriptAsync();

        await using var connection = fixture.Connect();
        var counts = await connection.QueryAsync<(string RoleId, int Items)>(
            "SELECT RoleId, COUNT(*) FROM AppRoleMenuItem GROUP BY RoleId ORDER BY RoleId");
        Assert.Equal([("Guest_1", 4), ("User", 4)], counts);
    }

    [Fact]
    public async Task Menu_is_the_union_of_the_users_roles_in_menu_order_without_empty_groups()
    {
        await AddOlga("User", "Guest_1");
        await Execute("DELETE FROM AppRoleMenuItem");
        await Assign("User", "/courses", "/publish-statuses");
        await Assign("Guest_1", "/partners", "/courses");

        Assert.Equal(
            ["系統管理 Admin: /publish-statuses", "課程管理 Course: /partners, /courses"],
            await Menu("olga", "User"));
    }

    [Fact]
    public async Task Order_follows_DisplayOrder_then_pkid()
    {
        await Execute("""
            UPDATE MenuGroup SET DisplayOrder = 0 WHERE LabelEn = N'Home';
            UPDATE MenuItem SET DisplayOrder = 1 WHERE Route IN (N'/partners', N'/courses');
            """);

        Assert.Equal(
            [
                "首頁 Home: /featured-promo-items",
                "系統管理 Admin: /app-roles, /app-users, /publish-statuses, /menus, /menu-authorizations",
                "課程管理 Course: /partners, /courses, /course-groups",
            ],
            await Menu("helen"));
    }

    [Fact]
    public async Task Roles_come_from_the_database_not_the_token()
    {
        await AddOlga();

        Assert.Empty(await Menu("olga", "Admin"));
        Assert.Equal(3, (await Menu("helen", "User")).Length);
    }

    [Fact]
    public async Task Admin_only_pages_never_reach_other_roles()
    {
        await AddOlga("User");
        await Assign("User", "/app-roles", "/app-users", "/publish-statuses", "/menus", "/menu-authorizations");

        Assert.Equal("系統管理 Admin: /publish-statuses", (await Menu("olga", "User"))[0]);
    }

    [Theory]
    [InlineData("nobody")]
    [InlineData("HELEN")] // the token names exactly one user
    public async Task Unknown_user_is_401(string userId) =>
        Assert.Equal(HttpStatusCode.Unauthorized, (await Get(userId, "Admin")).StatusCode);

    [Fact]
    public async Task Inactive_user_is_404()
    {
        var response = await Get("miles@example.com", "Admin");

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
    }

    [Fact]
    public async Task Running_the_script_again_keeps_later_edits()
    {
        await AddOlga("User");
        await Execute("""
            DELETE FROM AppRoleMenuItem WHERE MenuItemPkid IN (SELECT pkid FROM MenuItem WHERE Route <> N'/courses');
            DELETE FROM MenuItem WHERE Route = N'/partners';
            UPDATE MenuItem SET LabelZh = N'全部課程' WHERE Route = N'/courses';
            UPDATE MenuGroup SET LabelZh = N'課務' WHERE LabelEn = N'Course';
            """);

        await fixture.RunMenuScriptAsync();

        Assert.Equal(["課務 Course: /courses"], await Menu("olga", "User"));
        Assert.Equal("課務 Course: /course-groups, /courses", (await Menu("helen"))[1]);
    }
}
