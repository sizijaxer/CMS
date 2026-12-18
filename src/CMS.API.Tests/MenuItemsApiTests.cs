using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using CMS.API.Models;
using Dapper;
using Microsoft.AspNetCore.Mvc;

namespace CMS.API.Tests;

/// <summary>/api/menu-items and the page list, over the starting menu of database/menu.sql.</summary>
public class MenuItemsApiTests(CmsApiFixture fixture) : IClassFixture<CmsApiFixture>, IAsyncLifetime
{
    private const string Url = "/api/menu-items";
    private const string Admin = "Admin: /app-roles, /app-users, /publish-statuses, /menus, /menu-authorizations";
    private const string Course = "Course: /partners, /course-groups, /courses";
    private const string Home = "Home: /featured-promo-items";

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

    private async Task<List<MenuGroupNode>> Tree() =>
        (await _client.GetFromJsonAsync<List<MenuGroupNode>>("/api/menu-groups"))!;

    /// <summary>The tree as "group: route, route".</summary>
    private async Task<string[]> Menu() =>
        (await Tree()).Select(g => $"{g.LabelEn}: {string.Join(", ", g.Items.Select(i => i.Route))}").ToArray();

    private async Task<int> Group(string labelEn) => (await Tree()).Single(g => g.LabelEn == labelEn).Pkid;

    private async Task<int> Item(string route) =>
        (await Tree()).SelectMany(g => g.Items).Single(i => i.Route == route).Pkid;

    /// <summary>Every audit row as "table action description", oldest first.</summary>
    private Task<List<string>> Audits() =>
        Strings("SELECT CONCAT(TableName, ' ', ActionType, ' ', ActionDesc) FROM RowAudit ORDER BY pkid");

    private Task<List<string>> Assigned(string route) => Strings($"""
        SELECT a.RoleId FROM AppRoleMenuItem a JOIN MenuItem i ON i.pkid = a.MenuItemPkid
        WHERE i.Route = N'{route}' ORDER BY a.RoleId
        """);

    /// <summary>Takes the page out of the starting menu, so that it can be added.</summary>
    private Task Free(string route) => Execute($"""
        DELETE a FROM AppRoleMenuItem a JOIN MenuItem i ON i.pkid = a.MenuItemPkid WHERE i.Route = N'{route}';
        DELETE FROM MenuItem WHERE Route = N'{route}';
        """);

    /// <summary>PUTs the item as it is, with the given changes.</summary>
    private async Task<HttpResponseMessage> Change(
        string item, string? group = null, string? labelZh = null, string? route = null, string? icon = null)
    {
        var (current, parent) = (await Tree()).SelectMany(g => g.Items.Select(i => (i, g))).Single(x => x.i.Route == item);
        return await _client.PutAsJsonAsync(Url, new
        {
            pkid = current.Pkid,
            menuGroupPkid = group is null ? parent.Pkid : await Group(group),
            labelZh = labelZh ?? current.LabelZh,
            labelEn = current.LabelEn,
            route = route ?? current.Route,
            icon = icon ?? current.Icon,
        });
    }

    private static void AssertDone(HttpResponseMessage response) =>
        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);

    /// <summary>The refusal's text, after which the menu and its assignments are as the script made them.</summary>
    private async Task AssertRefused(HttpResponseMessage response, HttpStatusCode status, string detail)
    {
        Assert.Equal(status, response.StatusCode);
        Assert.Equal(detail, (await response.Content.ReadFromJsonAsync<ProblemDetails>())!.Detail);
        Assert.Equal([Admin, Course, Home], await Menu());
        Assert.Equal(["8"], await Strings("SELECT CAST(COUNT(*) AS varchar(9)) FROM AppRoleMenuItem"));
        Assert.Empty(await Audits());
    }

    // ---- page list ----

    [Fact]
    public async Task Page_list_has_every_page_with_its_Admin_only_flag()
    {
        var pages = await _client.GetFromJsonAsync<JsonElement>("/api/lookups/menu-pages");

        Assert.Equal(
            [
                "/app-roles*", "/app-users*", "/course-groups", "/courses", "/featured-promo-items",
                "/menu-authorizations*", "/menus*", "/partners", "/publish-statuses", "/token-usages*",
            ],
            pages.EnumerateArray()
                .Select(p => p.GetProperty("route").GetString() + (p.GetProperty("adminOnly").GetBoolean() ? "*" : ""))
                .Order(StringComparer.Ordinal));
    }

    // ---- add ----

    [Fact]
    public async Task New_item_has_trimmed_labels_goes_last_in_its_group_is_unassigned_and_audited()
    {
        await Free("/courses");
        await Execute("UPDATE MenuItem SET DisplayOrder = 40 WHERE Route = N'/partners'");
        var group = await Group("Course");

        var response = await _client.PostAsJsonAsync(Url, new
        {
            menuGroupPkid = group, labelZh = " 課程 ", labelEn = "\tCourse ", route = "/courses", icon = "pi-book",
        });

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var created = await response.Content.ReadFromJsonAsync<JsonElement>();
        var pkid = created.GetProperty("pkid").GetInt32();
        Assert.EndsWith($"{Url}/{pkid}", response.Headers.Location!.ToString());
        foreach (var item in new[] { created, await _client.GetFromJsonAsync<JsonElement>($"{Url}/{pkid}") })
            Assert.Equal(
                $$"""{"pkid":{{pkid}},"menuGroupPkid":{{group}},"labelZh":"課程","labelEn":"Course","route":"/courses","icon":"pi-book","displayOrder":41}""",
                JsonSerializer.Serialize(item, new JsonSerializerOptions
                {
                    Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
                }));
        Assert.Equal([Admin, "Course: /course-groups, /partners, /courses", Home], await Menu());
        Assert.Empty(await Assigned("/courses"));
        Assert.Equal([$"MenuItem Helen {pkid} Insert 課程"],
            await Strings("SELECT CONCAT(TableName, ' ', UserName, ' ', PrimaryKeyValues, ' ', ActionType, ' ', ActionDesc) FROM RowAudit"));
    }

    [Fact]
    public async Task First_item_of_an_empty_group_can_be_added()
    {
        await Free("/featured-promo-items");

        var response = await _client.PostAsJsonAsync(Url, new
        {
            menuGroupPkid = await Group("Home"), labelZh = "上稿", labelEn = "Promo", route = "/featured-promo-items", icon = "pi-calendar",
        });

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        Assert.Equal([Admin, Course, Home], await Menu());
    }

    [Fact]
    public async Task The_same_page_added_twice_at_the_same_time_is_added_once()
    {
        for (var round = 0; round < 5; round++)
        {
            await Free("/courses");
            var group = await Group("Course");

            var responses = await Task.WhenAll(Enumerable.Range(0, 6).Select(_ => _client.PostAsJsonAsync(Url, new
            {
                menuGroupPkid = group, labelZh = "課程", labelEn = "Course", route = "/courses", icon = "pi-book",
            })));

            Assert.Equal(
                [HttpStatusCode.Created, .. Enumerable.Repeat(HttpStatusCode.Conflict, 5)],
                responses.Select(r => r.StatusCode).Order());
        }
    }

    // ---- refused input ----

    public static TheoryData<string, string?, string> BadFields() => new()
    {
        { "MenuGroupPkid", null, "群組為必填" },
        { "LabelZh", null, "繁中名稱為必填" },
        { "LabelZh", "  ", "繁中名稱為必填" },
        { "LabelEn", new string('x', 101), "英文名稱不可超過 100 字" },
        { "Route", null, "頁面為必填" },
        { "Route", "/nowhere", "頁面不在可用清單中" },
        { "Route", "/courses/new", "頁面不在可用清單中" },
        { "Route", "https://example.com", "頁面不在可用清單中" },
        { "Icon", null, "圖示為必填" },
        { "Icon", "book", "圖示必須是 PrimeIcons 名稱，例如 pi-book" },
        { "Icon", "pi-book pi-spin", "圖示必須是 PrimeIcons 名稱，例如 pi-book" },
        { "Icon", "pi-book\n", "圖示必須是 PrimeIcons 名稱，例如 pi-book" },
        { "Icon", "pi-" + new string('x', 48), "圖示必須是 PrimeIcons 名稱，例如 pi-book" },
    };

    [Theory]
    [MemberData(nameof(BadFields))]
    public async Task Bad_field_is_400_and_changes_nothing(string field, string? value, string message)
    {
        var body = new Dictionary<string, object?>
        {
            ["Pkid"] = await Item("/courses"), ["MenuGroupPkid"] = await Group("Course"),
            ["LabelZh"] = "課", ["LabelEn"] = "C", ["Route"] = "/courses", ["Icon"] = "pi-book",
            [field] = value,
        };

        foreach (var response in new[] { await _client.PostAsJsonAsync(Url, body), await _client.PutAsJsonAsync(Url, body) })
        {
            Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
            var errors = (await response.Content.ReadFromJsonAsync<ValidationProblemDetails>())!.Errors;
            Assert.Equal([message], errors[field]);
        }

        Assert.Equal([Admin, Course, Home], await Menu());
        Assert.Empty(await Audits());
    }

    [Fact]
    public async Task Unknown_group_is_400()
    {
        var body = new
        {
            pkid = await Item("/courses"), menuGroupPkid = 999999, labelZh = "課", labelEn = "C", route = "/courses", icon = "pi-book",
        };

        foreach (var response in new[] { await _client.PostAsJsonAsync(Url, body), await _client.PutAsJsonAsync(Url, body) })
            await AssertRefused(response, HttpStatusCode.BadRequest, "選單群組不存在，可能已被刪除");
    }

    [Fact]
    public async Task Page_already_in_the_menu_is_409()
    {
        var added = await _client.PostAsJsonAsync(Url, new
        {
            menuGroupPkid = await Group("Home"), labelZh = "課", labelEn = "C", route = "/courses", icon = "pi-book",
        });

        await AssertRefused(added, HttpStatusCode.Conflict, "此頁面已在選單中");
        await AssertRefused(await Change("/partners", route: "/courses"), HttpStatusCode.Conflict, "此頁面已在選單中");
    }

    // ---- edit ----

    [Fact]
    public async Task Edit_keeps_the_place_and_the_assignments_and_audits_the_changed_columns()
    {
        await Free("/publish-statuses");

        AssertDone(await Change("/course-groups", labelZh: " 狀態 ", route: "/publish-statuses", icon: "pi-flag"));

        Assert.Equal(
            ["Admin: /app-roles, /app-users, /menus, /menu-authorizations", "Course: /partners, /publish-statuses, /courses", Home],
            await Menu());
        Assert.Equal(["Guest_1", "User"], await Assigned("/publish-statuses"));
        Assert.Equal(["MenuItem Update LabelZh,Route,Icon"], await Audits());
    }

    [Fact]
    public async Task Edit_without_a_change_writes_no_audit_row()
    {
        AssertDone(await Change("/courses"));

        Assert.Equal([Admin, Course, Home], await Menu());
        Assert.Empty(await Audits());
    }

    [Fact]
    public async Task Item_moved_to_another_group_goes_last_there()
    {
        await Execute("UPDATE MenuItem SET DisplayOrder = 70 WHERE Route = N'/app-roles'");

        AssertDone(await Change("/partners", group: "Admin"));

        Assert.Equal(
            [
                "Admin: /app-users, /publish-statuses, /menus, /menu-authorizations, /app-roles, /partners",
                "Course: /course-groups, /courses", Home,
            ],
            await Menu());
        Assert.Equal(["Guest_1", "User"], await Assigned("/partners"));
        Assert.Equal(["MenuItem Update MenuGroupPkid,DisplayOrder"], await Audits());
    }

    [Fact]
    public async Task Assigned_item_cannot_get_an_Admin_only_page()
    {
        await Free("/app-users");

        var response = await Change("/courses", route: "/app-users");

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        Assert.Equal("此項目已指派給角色，不可改為僅限 Admin 的頁面",
            (await response.Content.ReadFromJsonAsync<ProblemDetails>())!.Detail);
        Assert.Equal(["Guest_1", "User"], await Assigned("/courses"));
        Assert.Empty(await Audits());

        // PublishStatus starts without assignments.
        AssertDone(await Change("/publish-statuses", route: "/app-users"));
    }

    // ---- delete ----

    [Fact]
    public async Task Delete_removes_the_assignments_too_and_audits_each()
    {
        var pkid = await Item("/courses");

        AssertDone(await _client.DeleteAsync($"{Url}/{pkid}"));

        Assert.Equal([Admin, "Course: /partners, /course-groups", Home], await Menu());
        Assert.Equal(["6"], await Strings("SELECT CAST(COUNT(*) AS varchar(9)) FROM AppRoleMenuItem"));
        Assert.Equal(
            ["AppRoleMenuItem Delete Guest_1: /courses", "AppRoleMenuItem Delete User: /courses", "MenuItem Delete 課程"],
            (await Audits()).Order(StringComparer.Ordinal));
    }

    [Fact]
    public async Task Failed_delete_keeps_the_assignments_and_leaves_no_audit_row()
    {
        await Execute("CREATE TRIGGER FailDelete ON MenuItem AFTER DELETE AS THROW 50000, 'test failure', 1;");
        try
        {
            var response = await _client.DeleteAsync($"{Url}/{await Item("/courses")}");
            Assert.Equal(HttpStatusCode.InternalServerError, response.StatusCode);
        }
        finally
        {
            await Execute("DROP TRIGGER FailDelete");
        }

        Assert.Equal([Admin, Course, Home], await Menu());
        Assert.Equal(["Guest_1", "User"], await Assigned("/courses"));
        Assert.Empty(await Audits());
    }

    [Fact]
    public async Task Writes_and_reads_of_the_menu_at_the_same_time_are_never_a_500()
    {
        var reader = fixture.CreateClient();
        reader.DefaultRequestHeaders.Authorization = new("Bearer", CmsApiFixture.CreateToken(userId: "olga", roles: "Guest_1"));
        for (var round = 0; round < 10; round++)
        {
            await fixture.ResetDataAsync();
            await fixture.RunMenuScriptAsync();
            await Execute("""
                INSERT INTO AppUser (UserId, UserName, IsActive, PasswordHash) VALUES (N'olga', N'Olga', 1, N'secret-hash');
                INSERT INTO AppUserRole (UserId, RoleId) VALUES (N'olga', N'Guest_1');
                """);
            var courses = await Item("/courses");
            var partners = await Item("/partners");
            var status = await Item("/publish-statuses");
            var courseGroups = await Item("/course-groups");
            var group = await Group("Course");
            var home = await Group("Home");

            var reads = Enumerable.Range(0, 12).Select(i => i % 3 == 0
                ? _client.GetAsync("/api/menu-authorizations")
                : reader.GetAsync("/api/menu")).ToList();
            var regrouped = _client.PutAsJsonAsync(Url, new
            {
                pkid = courseGroups, menuGroupPkid = home, labelZh = "課程群組", labelEn = "CourseGroup", route = "/course-groups",
                icon = "pi-sitemap",
            });
            var groupDeleted = _client.DeleteAsync($"/api/menu-groups/{group}");
            var responses = await Task.WhenAll(
                _client.DeleteAsync($"{Url}/{courses}"),
                _client.DeleteAsync("/api/app-roles/User"),
                _client.DeleteAsync($"{Url}/{partners}"),
                _client.PutAsJsonAsync($"{Url}/{status}/move", new { direction = "up" }),
                _client.PutAsJsonAsync("/api/menu-authorizations", new
                {
                    add = new[] { new { roleId = "Guest_1", menuItemPkid = status } },
                    remove = new[] { new { roleId = "User", menuItemPkid = partners }, new { roleId = "Guest_1", menuItemPkid = courses } },
                }));

            Assert.All(await Task.WhenAll(reads), r => Assert.Equal(HttpStatusCode.OK, r.StatusCode));
            Assert.All([.. responses, await regrouped], AssertDone);
            // It is empty only if the three items have left it by then.
            Assert.Contains((await groupDeleted).StatusCode, new[] { HttpStatusCode.NoContent, HttpStatusCode.Conflict });
        }
    }

    // ---- the menu pages' own items ----

    [Theory]
    [InlineData("/menus")]
    [InlineData("/menu-authorizations")]
    public async Task Menu_pages_own_items_keep_their_page_and_cannot_be_deleted(string route)
    {
        const string text = "選單維護與選單權限的項目不可刪除或改為其他頁面";
        await AssertRefused(await _client.DeleteAsync($"{Url}/{await Item(route)}"), HttpStatusCode.Conflict, text);
        await Free("/partners");
        var changed = await Change(route, route: "/partners");
        Assert.Equal(HttpStatusCode.Conflict, changed.StatusCode);
        Assert.Equal(text, (await changed.Content.ReadFromJsonAsync<ProblemDetails>())!.Detail);

        AssertDone(await Change(route, group: "Home", labelZh: "選單", icon: "pi-bars"));
        AssertDone(await _client.PutAsJsonAsync($"{Url}/{await Item(route)}/move", new { direction = "up" }));

        Assert.Equal($"Home: {route}, /featured-promo-items", (await Menu())[2]);
        Assert.Equal("MenuItem Update MenuGroupPkid,LabelZh,Icon,DisplayOrder", (await Audits())[0]);
    }

    // ---- move ----

    [Theory]
    [InlineData("/course-groups", "up", "Course: /course-groups, /partners, /courses")]
    [InlineData("/course-groups", "down", "Course: /partners, /courses, /course-groups")]
    public async Task Move_swaps_an_item_with_its_neighbour_in_the_group_and_audits_both(
        string route, string direction, string expected)
    {
        AssertDone(await _client.PutAsJsonAsync($"{Url}/{await Item(route)}/move", new { direction }));

        Assert.Equal([Admin, expected, Home], await Menu());
        Assert.Equal(["MenuItem Update DisplayOrder", "MenuItem Update DisplayOrder"], await Audits());
    }

    [Theory]
    [InlineData("/partners", "up")]
    [InlineData("/courses", "down")]
    [InlineData("/featured-promo-items", "up")]
    public async Task Move_at_the_edge_of_the_group_changes_nothing(string route, string direction)
    {
        AssertDone(await _client.PutAsJsonAsync($"{Url}/{await Item(route)}/move", new { direction }));

        Assert.Equal([Admin, Course, Home], await Menu());
        Assert.Empty(await Audits());
    }

    [Fact]
    public async Task Move_changes_the_order_among_items_with_the_same_DisplayOrder()
    {
        await Execute("UPDATE MenuItem SET DisplayOrder = 5");

        AssertDone(await _client.PutAsJsonAsync($"{Url}/{await Item("/courses")}/move", new { direction = "up" }));

        Assert.Equal([Admin, "Course: /partners, /courses, /course-groups", Home], await Menu());
    }

    [Fact]
    public async Task Move_with_a_bad_direction_is_400()
    {
        var response = await _client.PutAsJsonAsync($"{Url}/{await Item("/courses")}/move", new { direction = "left" });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal([Admin, Course, Home], await Menu());
    }

    // ---- access and missing items ----

    [Theory]
    [InlineData("GET", "/api/menu-items/{0}")]
    [InlineData("POST", "/api/menu-items")]
    [InlineData("PUT", "/api/menu-items")]
    [InlineData("PUT", "/api/menu-items/{0}/move")]
    [InlineData("DELETE", "/api/menu-items/{0}")]
    [InlineData("GET", "/api/lookups/menu-pages")]
    public async Task Every_endpoint_is_403_for_other_roles_and_changes_nothing(string method, string path)
    {
        var pkid = await Item("/courses");
        var client = fixture.CreateClient();
        client.DefaultRequestHeaders.Authorization = new("Bearer", CmsApiFixture.CreateToken(roles: "User"));
        var request = new HttpRequestMessage(new HttpMethod(method), string.Format(path, pkid));
        if (method is "POST" or "PUT")
            request.Content = JsonContent.Create(new
            {
                pkid, menuGroupPkid = await Group("Home"), labelZh = "改", labelEn = "Changed", route = "/courses",
                icon = "pi-book", direction = "up",
            });

        Assert.Equal(HttpStatusCode.Forbidden, (await client.SendAsync(request)).StatusCode);

        Assert.Equal([Admin, Course, Home], await Menu());
        Assert.Empty(await Audits());
    }

    [Fact]
    public async Task Unknown_item_is_404_and_writes_no_audit_row()
    {
        var responses = new[]
        {
            await _client.GetAsync($"{Url}/999999"),
            await _client.PutAsJsonAsync(Url, new
            {
                pkid = 999999, menuGroupPkid = await Group("Home"), labelZh = "甲", labelEn = "A", route = "/courses", icon = "pi-book",
            }),
            await _client.PutAsJsonAsync($"{Url}/999999/move", new { direction = "up" }),
            await _client.DeleteAsync($"{Url}/999999"),
        };

        foreach (var response in responses)
            await AssertRefused(response, HttpStatusCode.NotFound, "找不到選單項目「999999」");
    }
}
