using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using CMS.API.Models;
using Dapper;

namespace CMS.API.Tests;

public class CourseGroupsApiTests(CmsApiFixture fixture) : IClassFixture<CmsApiFixture>, IAsyncLifetime
{
    private const string Url = "/api/course-groups";
    private readonly HttpClient _client = fixture.CreateClient();

    public Task InitializeAsync() => fixture.ResetDataAsync();

    public Task DisposeAsync() => Task.CompletedTask;

    private Task<CourseGroup?> GetGroup(int id) => _client.GetFromJsonAsync<CourseGroup>($"{Url}/{id}");

    private static async Task AssertProblem(HttpResponseMessage response, HttpStatusCode status, string text)
    {
        Assert.Equal(status, response.StatusCode);
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Contains(text, body.GetProperty("detail").GetString());
    }

    /// <summary>A course with no FAQ, link or hot-course rows: the cascade would delete it silently.</summary>
    private static int _courses;

    private async Task AddCourse(int groupPkid)
    {
        var courseId = $"C{Interlocked.Increment(ref _courses)}";
        await using var connection = fixture.Connect();
        await connection.ExecuteAsync("""
            INSERT INTO Course (Title, CourseId, ProdCourseId, FriendlyUrl, DisplayOrder, Partner_pkid,
                CourseGroup_pkid, PublishStatus_pkid, ScheduleOn, ScheduleOff, Hour, ListPrice, LearningCredit, CanRepeat)
            VALUES (N'C', @courseId, 'C', N'c', 1, 1, @groupPkid, 2, '2026-01-01', '2036-01-01', 1, 1, 1, 0)
            """, new { groupPkid, courseId });
    }

    private async Task AddPartnerCourseGroup(int groupPkid)
    {
        await using var connection = fixture.Connect();
        await connection.ExecuteAsync("""
            INSERT INTO PartnerCourseGroup (Partner_pkid, CourseGroup_pkid, DisplayOrder, Description)
            VALUES (1, @groupPkid, 1, N'PG')
            """, new { groupPkid });
    }

    private async Task<int> Count(string table)
    {
        await using var connection = fixture.Connect();
        return await connection.ExecuteScalarAsync<int>($"SELECT COUNT(*) FROM {table}");
    }

    // ---- list / filter ----

    [Fact]
    public async Task GetAll_returns_groups_newest_first_with_usage_counts()
    {
        await AddCourse(1);
        await AddCourse(1);
        await AddPartnerCourseGroup(1);
        await AddPartnerCourseGroup(2);

        var groups = await _client.GetFromJsonAsync<List<CourseGroup>>(Url);

        Assert.Equal([3, 2, 1], groups!.Select(g => (int)g.Pkid));
        Assert.Equal(
            [("100%_空群組", 0, 0), ("Oracle SQL/DB系列", 0, 1), ("轉職培訓", 2, 1)],
            groups!.Select(g => (g.Description, g.CourseCount, g.PartnerCourseGroupCount)));
    }

    [Theory]
    [InlineData(null, "3,2,1")]
    [InlineData("  ", "3,2,1")]
    [InlineData("oracle", "2")]     // case-insensitive
    [InlineData("轉職", "1")]
    [InlineData("系列", "2")]
    [InlineData("%", "3")]          // wildcards are literals
    [InlineData("_", "3")]
    [InlineData("nothing", "")]
    public async Task Query_filters_by_keyword(string? keyword, string expected)
    {
        var response = await _client.PostAsJsonAsync($"{Url}/query", new CourseGroupQuery { Keyword = keyword });

        response.EnsureSuccessStatusCode();
        var groups = await response.Content.ReadFromJsonAsync<List<CourseGroup>>();
        Assert.Equal(expected, string.Join(",", groups!.Select(g => g.Pkid)));
    }

    // ---- view ----

    [Fact]
    public async Task Get_returns_the_group_with_counts()
    {
        await AddCourse(1);

        var group = await GetGroup(1);

        Assert.Equal(("轉職培訓", 1, 0), (group!.Description, group.CourseCount, group.PartnerCourseGroupCount));
    }

    [Theory]
    [InlineData(99)]
    [InlineData(40000)] // outside smallint
    public async Task Get_unknown_group_returns_404(int id) =>
        await AssertProblem(await _client.GetAsync($"{Url}/{id}"), HttpStatusCode.NotFound, $"{id}");

    // ---- add ----

    [Fact]
    public async Task Create_assigns_a_new_pkid_and_trims_the_description()
    {
        var response = await _client.PostAsJsonAsync(
            Url, new CourseGroupRequest { Pkid = 1, Description = "  新群組 " }); // pkid ignored

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var created = await response.Content.ReadFromJsonAsync<CourseGroup>();
        Assert.Equal(("新群組", 4), (created!.Description, (int)created.Pkid));
        Assert.EndsWith($"{Url}/4", response.Headers.Location!.ToString());
        Assert.Equal("轉職培訓", (await GetGroup(1))!.Description);
    }

    public static TheoryData<object> InvalidRequests => new()
    {
        new { },
        new { description = "" },
        new { description = "  " },
        new { description = new string('x', 101) },
    };

    [Theory]
    [MemberData(nameof(InvalidRequests), DisableDiscoveryEnumeration = true)]
    public async Task Invalid_request_returns_400_for_the_description(object request)
    {
        foreach (var response in new[]
                 {
                     await _client.PostAsJsonAsync(Url, request),
                     await _client.PutAsJsonAsync(Url, request),
                 })
        {
            Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
            var body = await response.Content.ReadFromJsonAsync<JsonElement>();
            Assert.True(body.GetProperty("errors").TryGetProperty("Description", out _), body.ToString());
        }

        Assert.Equal(3, await Count("CourseGroup"));
    }

    // ---- edit ----

    [Fact]
    public async Task Update_changes_only_the_given_group()
    {
        var response = await _client.PutAsJsonAsync(
            Url, new CourseGroupRequest { Pkid = 2, Description = " Oracle系列 " });

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        Assert.Equal("Oracle系列", (await GetGroup(2))!.Description);
        Assert.Equal("轉職培訓", (await GetGroup(1))!.Description);
    }

    [Fact]
    public async Task Update_unknown_group_returns_404() =>
        await AssertProblem(
            await _client.PutAsJsonAsync(Url, new CourseGroupRequest { Pkid = 99, Description = "x" }),
            HttpStatusCode.NotFound, "99");

    [Fact]
    public async Task Update_without_a_pkid_returns_404_and_changes_nothing()
    {
        var before = await _client.GetStringAsync(Url);

        foreach (var request in new object[] { new { description = "x" }, new { pkid = (short?)null, description = "x" } })
            await AssertProblem(await _client.PutAsJsonAsync(Url, request), HttpStatusCode.NotFound, "0");

        Assert.Equal(before, await _client.GetStringAsync(Url));
    }

    // ---- delete ----

    [Fact]
    public async Task Delete_removes_an_unused_group()
    {
        Assert.Equal(HttpStatusCode.NoContent, (await _client.DeleteAsync($"{Url}/3")).StatusCode);
        await AssertProblem(await _client.DeleteAsync($"{Url}/3"), HttpStatusCode.NotFound, "3");
        Assert.Equal(2, await Count("CourseGroup"));
    }

    [Fact]
    public async Task Delete_group_with_courses_returns_409_and_does_not_cascade_to_the_courses()
    {
        // Course.CourseGroup_pkid is ON DELETE CASCADE: without the check these courses would be deleted too.
        await AddCourse(1);
        await AddCourse(1);

        await AssertProblem(
            await _client.DeleteAsync($"{Url}/1"), HttpStatusCode.Conflict, "「轉職培訓」仍有 2 門課程、0 個合作廠商課程群組");

        Assert.NotNull(await GetGroup(1));
        Assert.Equal(2, await Count("Course"));
    }

    [Fact]
    public async Task Delete_group_used_by_a_partner_course_group_returns_409_and_keeps_both()
    {
        await AddPartnerCourseGroup(2);

        await AssertProblem(
            await _client.DeleteAsync($"{Url}/2"), HttpStatusCode.Conflict, "仍有 0 門課程、1 個合作廠商課程群組");

        Assert.NotNull(await GetGroup(2));
        Assert.Equal(1, await Count("PartnerCourseGroup"));
    }

    [Fact]
    public async Task Delete_group_with_courses_and_partner_course_groups_returns_409()
    {
        await AddCourse(1);
        await AddPartnerCourseGroup(1);

        await AssertProblem(
            await _client.DeleteAsync($"{Url}/1"), HttpStatusCode.Conflict, "仍有 1 門課程、1 個合作廠商課程群組");

        Assert.Equal((1, 1), (await Count("Course"), await Count("PartnerCourseGroup")));
        Assert.Equal(3, await Count("CourseGroup"));
    }

    // ---- lookup ----

    [Fact]
    public async Task Lookup_returns_a_slim_list_by_pkid()
    {
        var json = await _client.GetStringAsync("/api/lookups/course-groups");
        var groups = JsonSerializer.Deserialize<List<CourseGroupLookup>>(json, JsonSerializerOptions.Web);

        Assert.Equal([1, 2, 3], groups!.Select(g => (int)g.Pkid));
        Assert.Equal("轉職培訓", groups![0].Description);
        Assert.DoesNotContain("courseCount", json);
    }
}
