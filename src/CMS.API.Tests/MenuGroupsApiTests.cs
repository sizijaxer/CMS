using System.Net;
using System.Net.Http.Json;
using CMS.API.Models;
using Dapper;
using Microsoft.AspNetCore.Mvc;

namespace CMS.API.Tests;

/// <summary>/api/menu-groups: the menu editor's tree and groups, over the starting menu of database/menu.sql.</summary>
public class MenuGroupsApiTests(CmsApiFixture fixture) : IClassFixture<CmsApiFixture>, IAsyncLifetime
{
    private const string Url = "/api/menu-groups";
    private readonly HttpClient _client = fixture.CreateClient();

    public async Task InitializeAsync()
    {
        await fixture.ResetDataAsync();
        await fixture.RunMenuScriptAsync();
    }

    public Task DisposeAsync() => Task.CompletedTask;

    private async Task<List<MenuGroupNode>> Tree() => (await _client.GetFromJsonAsync<List<MenuGroupNode>>(Url))!;

    private async Task<string[]> Order() => (await Tree()).Select(g => g.LabelEn).ToArray();

    private async Task<int> Pkid(string labelEn) => (await Tree()).Single(g => g.LabelEn == labelEn).Pkid;

    private async Task Execute(string sql)
    {
        await using var connection = fixture.Connect();
        await connection.ExecuteAsync(sql);
    }

    private static async Task<string?> Detail(HttpResponseMessage response, HttpStatusCode status)
    {
        Assert.Equal(status, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<ProblemDetails>())!.Detail;
    }

    // ---- read ----

    [Fact]
    public async Task Tree_has_every_group_in_order_with_its_items_in_order()
    {
        await Execute("""
            INSERT INTO MenuGroup (LabelZh, LabelEn, DisplayOrder) VALUES (N'空的', N'Empty', 2);
            UPDATE MenuItem SET DisplayOrder = 1 WHERE Route IN (N'/partners', N'/courses');
            """);

        Assert.Equal(
            [
                "系統管理 Admin: /app-roles, /app-users, /publish-statuses, /menus, /menu-authorizations",
                "課程管理 Course: /partners, /courses, /course-groups",
                "空的 Empty: ",
                "首頁 Home: /featured-promo-items",
            ],
            (await Tree()).Select(g => $"{g.LabelZh} {g.LabelEn}: {string.Join(", ", g.Items.Select(i => i.Route))}"));
    }

    [Fact]
    public async Task Get_returns_one_group_with_its_items()
    {
        var group = await _client.GetFromJsonAsync<MenuGroupNode>($"{Url}/{await Pkid("Admin")}");

        Assert.Equal(("系統管理", "Admin", 1), (group!.LabelZh, group.LabelEn, group.DisplayOrder));
        var item = group.Items[3];
        Assert.Equal(("選單維護", "Menu", "/menus", "pi-list", 4),
            (item.LabelZh, item.LabelEn, item.Route, item.Icon, item.DisplayOrder));
    }

    // ---- add and rename ----

    [Fact]
    public async Task New_group_has_trimmed_labels_goes_last_and_is_audited()
    {
        await Execute("UPDATE MenuGroup SET DisplayOrder = 40 WHERE LabelEn = N'Admin'");

        var response = await _client.PostAsJsonAsync(Url, new { labelZh = " 報表 ", labelEn = "\tReports " });

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var created = (await response.Content.ReadFromJsonAsync<MenuGroupNode>())!;
        Assert.Equal(("報表", "Reports", 41), (created.LabelZh, created.LabelEn, created.DisplayOrder));
        Assert.Empty(created.Items);
        Assert.EndsWith($"{Url}/{created.Pkid}", response.Headers.Location!.ToString());
        Assert.Equal(["Course", "Home", "Admin", "Reports"], await Order());
        Assert.Equal([new Audit("MenuGroup", "Helen", $"{created.Pkid}", "Insert", "報表")], await AuditRows());
    }

    [Fact]
    public async Task First_group_of_an_empty_menu_can_be_added()
    {
        await fixture.ResetDataAsync();

        var response = await _client.PostAsJsonAsync(Url, new { labelZh = "報表", labelEn = "Reports" });

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        Assert.Equal(["Reports"], await Order());
    }

    [Fact]
    public async Task Groups_added_at_the_same_time_get_different_places()
    {
        var responses = await Task.WhenAll(Enumerable.Range(0, 10)
            .Select(i => _client.PostAsJsonAsync(Url, new { labelZh = $"群組{i}", labelEn = $"G{i}" })));

        Assert.All(responses, r => Assert.Equal(HttpStatusCode.Created, r.StatusCode));
        Assert.Equal(Enumerable.Range(1, 13), (await Tree()).Select(g => g.DisplayOrder));
    }

    [Fact]
    public async Task Rename_trims_the_labels_keeps_the_place_and_audits_the_changed_columns()
    {
        var pkid = await Pkid("Course");

        var response = await _client.PutAsJsonAsync(Url, new { pkid, labelZh = " 課務 ", labelEn = "Course " });

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        var group = (await Tree())[1];
        Assert.Equal((pkid, "課務", "Course", 2, 3),
            (group.Pkid, group.LabelZh, group.LabelEn, group.DisplayOrder, group.Items.Count));
        Assert.Equal([new Audit("MenuGroup", "Helen", $"{pkid}", "Update", "LabelZh")], await AuditRows());
    }

    [Fact]
    public async Task Labels_of_100_characters_are_accepted_whatever_surrounds_them()
    {
        var label = new string('字', 100);

        var response = await _client.PostAsJsonAsync(Url, new { labelZh = $" {label} ", labelEn = label });

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        Assert.Equal(label, (await Tree())[^1].LabelZh);
    }

    public static TheoryData<string?, string> BadLabels() => new()
    {
        { null, "為必填" },
        { "", "為必填" },
        { "  ", "為必填" },
        { new string('x', 101), "不可超過 100 字" },
    };

    [Theory]
    [MemberData(nameof(BadLabels))]
    public async Task Bad_labels_are_400_per_field_and_change_nothing(string? label, string message)
    {
        var body = new { pkid = await Pkid("Home"), labelZh = label, labelEn = label };

        foreach (var response in new[] { await _client.PostAsJsonAsync(Url, body), await _client.PutAsJsonAsync(Url, body) })
        {
            Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
            var errors = (await response.Content.ReadFromJsonAsync<ValidationProblemDetails>())!.Errors;
            Assert.Equal([$"繁中名稱{message}"], errors["LabelZh"]);
            Assert.Equal([$"英文名稱{message}"], errors["LabelEn"]);
        }

        Assert.Equal(["Admin", "Course", "Home"], await Order());
        Assert.Empty(await AuditRows());
    }

    // ---- delete ----

    [Fact]
    public async Task Empty_group_is_deleted_and_audited()
    {
        await Execute("INSERT INTO MenuGroup (LabelZh, LabelEn, DisplayOrder) VALUES (N'空的', N'Empty', 9)");
        var pkid = await Pkid("Empty");

        Assert.Equal(HttpStatusCode.NoContent, (await _client.DeleteAsync($"{Url}/{pkid}")).StatusCode);

        Assert.Equal(["Admin", "Course", "Home"], await Order());
        Assert.Equal([new Audit("MenuGroup", "Helen", $"{pkid}", "Delete", "空的")], await AuditRows());
    }

    [Fact]
    public async Task Group_with_items_is_not_deleted()
    {
        var response = await _client.DeleteAsync($"{Url}/{await Pkid("Home")}");

        Assert.Equal("此群組仍有選單項目，無法刪除", await Detail(response, HttpStatusCode.Conflict));
        Assert.Equal(["Admin", "Course", "Home"], await Order());
        Assert.Empty(await AuditRows());
    }

    // ---- move ----

    private async Task Move(string labelEn, string direction)
    {
        var response = await _client.PutAsJsonAsync($"{Url}/{await Pkid(labelEn)}/move", new { direction });
        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
    }

    /// <summary>The groups the RowAudit rows name, each with the changed columns.</summary>
    private async Task<string[]> AuditedMoves()
    {
        var labels = (await Tree()).ToDictionary(g => $"{g.Pkid}", g => g.LabelEn);
        return (await AuditRows())
            .Select(a => $"{a.TableName} {a.ActionType} {labels[a.PrimaryKeyValues]}: {a.ActionDesc}")
            .Order().ToArray();
    }

    [Theory]
    [InlineData("Home", "up")]
    [InlineData("Course", "down")]
    public async Task Move_swaps_a_group_with_its_neighbour_and_audits_both(string labelEn, string direction)
    {
        await Move(labelEn, direction);

        Assert.Equal(["Admin", "Home", "Course"], await Order());
        Assert.Equal(
            ["MenuGroup Update Course: DisplayOrder", "MenuGroup Update Home: DisplayOrder"], await AuditedMoves());
    }

    [Theory]
    [InlineData("Admin", "up")]
    [InlineData("Home", "down")]
    public async Task Move_at_the_edge_changes_nothing(string labelEn, string direction)
    {
        await Move(labelEn, direction);

        Assert.Equal(["Admin 1", "Course 2", "Home 3"], (await Tree()).Select(g => $"{g.LabelEn} {g.DisplayOrder}"));
        Assert.Empty(await AuditRows());
    }

    [Theory]
    [InlineData("Course", "up", new[] { "Course", "Admin", "Home", "Last" })]
    [InlineData("Course", "down", new[] { "Admin", "Home", "Course", "Last" })]
    [InlineData("Home", "up", new[] { "Admin", "Home", "Course", "Last" })]
    [InlineData("Last", "up", new[] { "Admin", "Course", "Last", "Home" })]
    public async Task Move_changes_the_order_among_groups_with_the_same_DisplayOrder(
        string labelEn, string direction, string[] expected)
    {
        await Execute("""
            INSERT INTO MenuGroup (LabelZh, LabelEn, DisplayOrder) VALUES (N'最後', N'Last', 5);
            UPDATE MenuGroup SET DisplayOrder = 5;
            """);

        await Move(labelEn, direction);

        Assert.Equal(expected, await Order());
        // Only the groups that no longer have the 5 they started with.
        Assert.Equal(
            (await Tree()).Where(g => g.DisplayOrder != 5).Select(g => $"MenuGroup Update {g.LabelEn}: DisplayOrder").Order(),
            await AuditedMoves());
    }

    [Fact]
    public async Task Move_leaves_groups_that_need_no_change_alone()
    {
        await Execute("""
            INSERT INTO MenuGroup (LabelZh, LabelEn, DisplayOrder) VALUES (N'最後', N'Last', 70);
            UPDATE MenuGroup SET DisplayOrder = 7 WHERE LabelEn IN (N'Admin', N'Course');
            UPDATE MenuGroup SET DisplayOrder = 30 WHERE LabelEn = N'Home';
            """);

        await Move("Course", "up");

        Assert.Equal(["Course 7", "Admin 8", "Home 30", "Last 70"], (await Tree()).Select(g => $"{g.LabelEn} {g.DisplayOrder}"));
        Assert.Equal(["MenuGroup Update Admin: DisplayOrder"], await AuditedMoves());
    }

    [Fact]
    public async Task Moves_at_the_same_time_are_all_applied()
    {
        var pkid = await Pkid("Admin");
        await Execute(string.Concat(Enumerable.Range(4, 8).Select(
            i => $"INSERT INTO MenuGroup (LabelZh, LabelEn, DisplayOrder) VALUES (N'群組', N'G{i}', {i});")));

        var responses = await Task.WhenAll(Enumerable.Range(0, 8)
            .Select(_ => _client.PutAsJsonAsync($"{Url}/{pkid}/move", new { direction = "down" })));

        Assert.All(responses, r => Assert.Equal(HttpStatusCode.NoContent, r.StatusCode));
        var tree = await Tree();
        Assert.Equal("Admin", tree[8].LabelEn);
        Assert.Equal(Enumerable.Range(1, 11), tree.Select(g => g.DisplayOrder));
        Assert.Equal(16, (await AuditRows()).Count);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("left")]
    public async Task Move_with_a_bad_direction_is_400_and_changes_nothing(string? direction)
    {
        var response = await _client.PutAsJsonAsync($"{Url}/{await Pkid("Course")}/move", new { direction });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var errors = (await response.Content.ReadFromJsonAsync<ValidationProblemDetails>())!.Errors;
        Assert.Equal(["移動方向須為 up 或 down"], errors["Direction"]);
        Assert.Equal(["Admin", "Course", "Home"], await Order());
        Assert.Empty(await AuditRows());
    }

    // ---- access and missing groups ----

    [Theory]
    [InlineData("GET", "")]
    [InlineData("GET", "/{0}")]
    [InlineData("POST", "")]
    [InlineData("PUT", "")]
    [InlineData("PUT", "/{0}/move")]
    [InlineData("DELETE", "/{0}")]
    public async Task Every_endpoint_is_403_for_other_roles_and_changes_nothing(string method, string path)
    {
        await Execute("INSERT INTO MenuGroup (LabelZh, LabelEn, DisplayOrder) VALUES (N'空的', N'Empty', 9)");
        var pkid = await Pkid("Empty");
        var client = fixture.CreateClient();
        client.DefaultRequestHeaders.Authorization = new("Bearer", CmsApiFixture.CreateToken(roles: "User"));
        var request = new HttpRequestMessage(new HttpMethod(method), Url + string.Format(path, pkid));
        if (method is "POST" or "PUT")
            request.Content = JsonContent.Create(new { pkid, labelZh = "改", labelEn = "Changed", direction = "up" });

        Assert.Equal(HttpStatusCode.Forbidden, (await client.SendAsync(request)).StatusCode);

        Assert.Equal(["Admin", "Course", "Home", "Empty"], await Order());
        Assert.Empty(await AuditRows());
    }

    [Fact]
    public async Task Unknown_group_is_404_and_writes_no_audit_row()
    {
        var responses = new[]
        {
            await _client.GetAsync($"{Url}/999999"),
            await _client.PutAsJsonAsync(Url, new { pkid = 999999, labelZh = "甲", labelEn = "A" }),
            await _client.PutAsJsonAsync($"{Url}/999999/move", new { direction = "up" }),
            await _client.DeleteAsync($"{Url}/999999"),
        };

        foreach (var response in responses)
            Assert.Equal("找不到選單群組「999999」", await Detail(response, HttpStatusCode.NotFound));
        Assert.Empty(await AuditRows());
    }

    private sealed record Audit(string TableName, string UserName, string PrimaryKeyValues, string ActionType, string? ActionDesc);

    private async Task<List<Audit>> AuditRows()
    {
        await using var connection = fixture.Connect();
        return (await connection.QueryAsync<Audit>(
            "SELECT TableName, UserName, PrimaryKeyValues, ActionType, ActionDesc FROM RowAudit ORDER BY pkid")).AsList();
    }
}
