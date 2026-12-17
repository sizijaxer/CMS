using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using CMS.API.Models;
using Dapper;

namespace CMS.API.Tests;

public class PublishStatusesApiTests(CmsApiFixture fixture) : IClassFixture<CmsApiFixture>, IAsyncLifetime
{
    private const string Url = "/api/publish-statuses";
    private readonly HttpClient _client = fixture.CreateClient();

    public Task InitializeAsync() => fixture.ResetDataAsync();

    public Task DisposeAsync() => Task.CompletedTask;

    private static PublishStatusRequest NewStatus(int pkid = 4) => new()
    {
        Pkid = pkid,
        Description = "審核中",
        IsDraft = true,
        IsPublished = false,
        IsDiscontinued = true,
    };

    private Task<PublishStatus?> GetStatus(int id) => _client.GetFromJsonAsync<PublishStatus>($"{Url}/{id}");

    private static async Task AssertProblem(HttpResponseMessage response, HttpStatusCode status, string text)
    {
        Assert.Equal(status, response.StatusCode);
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Contains(text, body.GetProperty("detail").GetString());
    }

    // ---- list / filter ----

    [Fact]
    public async Task GetAll_returns_statuses_ordered_by_pkid()
    {
        var statuses = await _client.GetFromJsonAsync<List<PublishStatus>>(Url);

        Assert.Equal([1, 2, 3], statuses!.Select(s => (int)s.Pkid));
        Assert.Equal("草稿", statuses![0].Description);
        Assert.Equal([true, false, false], statuses.Select(s => s.IsDraft));
        Assert.Equal([false, true, false], statuses.Select(s => s.IsPublished));
        Assert.Equal([false, false, true], statuses.Select(s => s.IsDiscontinued));
    }

    [Theory]
    [InlineData(null, null, null, null, "1,2,3")]
    [InlineData("  ", null, null, null, "1,2,3")]
    [InlineData("架", null, null, null, "2,3")]
    [InlineData("%", null, null, null, "2")]      // wildcards are literals
    [InlineData("_", null, null, null, "2")]
    [InlineData(null, true, null, null, "1")]
    [InlineData(null, false, null, null, "2,3")]
    [InlineData(null, null, true, null, "2")]
    [InlineData(null, null, false, null, "1,3")]
    [InlineData(null, null, null, true, "3")]
    [InlineData(null, null, null, false, "1,2")]
    [InlineData("架", null, false, null, "3")]
    [InlineData("草稿", false, null, null, "")]
    public async Task Query_filters_by_keyword_and_flags(
        string? keyword, bool? draft, bool? published, bool? discontinued, string expected)
    {
        var response = await _client.PostAsJsonAsync($"{Url}/query", new PublishStatusQuery
        {
            Keyword = keyword,
            IsDraft = draft,
            IsPublished = published,
            IsDiscontinued = discontinued,
        });

        response.EnsureSuccessStatusCode();
        var statuses = await response.Content.ReadFromJsonAsync<List<PublishStatus>>();
        Assert.Equal(expected, string.Join(",", statuses!.Select(s => s.Pkid)));
    }

    // ---- view ----

    [Fact]
    public async Task Get_returns_the_status() => Assert.Equal("已下架", (await GetStatus(3))!.Description);

    [Theory]
    [InlineData(99)]
    [InlineData(300)] // outside tinyint
    public async Task Get_unknown_status_returns_404(int id) =>
        await AssertProblem(await _client.GetAsync($"{Url}/{id}"), HttpStatusCode.NotFound, $"{id}");

    // ---- add ----

    [Theory]
    [InlineData(0)]
    [InlineData(4)]
    [InlineData(255)]
    public async Task Create_persists_the_status_under_the_given_pkid(int pkid)
    {
        var request = NewStatus(pkid);
        request.Description = "  審核中 ";

        var response = await _client.PostAsJsonAsync(Url, request);

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        Assert.EndsWith($"{Url}/{pkid}", response.Headers.Location!.ToString());
        Assert.Equal(pkid, (await response.Content.ReadFromJsonAsync<PublishStatus>())!.Pkid);
        var saved = await GetStatus(pkid);
        Assert.Equal(
            ("審核中", true, false, true),
            (saved!.Description, saved.IsDraft, saved.IsPublished, saved.IsDiscontinued));
    }

    [Fact]
    public async Task Create_duplicate_pkid_returns_409_and_keeps_the_original()
    {
        await AssertProblem(await _client.PostAsJsonAsync(Url, NewStatus(1)), HttpStatusCode.Conflict, "已存在");
        Assert.Equal("草稿", (await GetStatus(1))!.Description);
    }

    public static TheoryData<string, object> InvalidRequests => new()
    {
        { "Pkid", new { description = "x" } },
        { "Pkid", new { pkid = -1, description = "x" } },
        { "Pkid", new { pkid = 256, description = "x" } },
        { "Description", new { pkid = 4 } },
        { "Description", new { pkid = 4, description = "  " } },
        { "Description", new { pkid = 4, description = new string('x', 51) } },
    };

    [Theory]
    [MemberData(nameof(InvalidRequests), DisableDiscoveryEnumeration = true)]
    public async Task Invalid_request_returns_400_for_the_field(string field, object request)
    {
        foreach (var response in new[]
                 {
                     await _client.PostAsJsonAsync(Url, request),
                     await _client.PutAsJsonAsync(Url, request),
                 })
        {
            Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
            var body = await response.Content.ReadFromJsonAsync<JsonElement>();
            Assert.True(body.GetProperty("errors").TryGetProperty(field, out _), body.ToString());
        }
    }

    [Theory]
    [InlineData("isDraft", "IsDraft")]
    [InlineData("isPublished", "IsPublished")]
    [InlineData("isDiscontinued", "IsDiscontinued")]
    public async Task Missing_flag_returns_400_and_changes_nothing(string omitted, string field)
    {
        var request = new Dictionary<string, object>
        {
            ["pkid"] = 2, ["description"] = "x", ["isDraft"] = true, ["isPublished"] = true, ["isDiscontinued"] = true,
        };
        request.Remove(omitted);
        var before = await _client.GetStringAsync($"{Url}/2");

        await Invalid_request_returns_400_for_the_field(field, request);

        Assert.Equal(before, await _client.GetStringAsync($"{Url}/2"));
    }

    // ---- edit ----

    [Fact]
    public async Task Update_changes_only_the_given_status()
    {
        var response = await _client.PutAsJsonAsync(Url, NewStatus(2));

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        var saved = await GetStatus(2);
        Assert.Equal(
            ("審核中", true, false, true),
            (saved!.Description, saved.IsDraft, saved.IsPublished, saved.IsDiscontinued));
        Assert.Equal("草稿", (await GetStatus(1))!.Description);
    }

    [Fact]
    public async Task Update_unknown_status_returns_404() =>
        await AssertProblem(await _client.PutAsJsonAsync(Url, NewStatus(99)), HttpStatusCode.NotFound, "99");

    // ---- delete ----

    [Fact]
    public async Task Delete_removes_an_unused_status()
    {
        Assert.Equal(HttpStatusCode.NoContent, (await _client.DeleteAsync($"{Url}/3")).StatusCode);
        await AssertProblem(await _client.DeleteAsync($"{Url}/3"), HttpStatusCode.NotFound, "3");
    }

    [Fact]
    public async Task Delete_status_in_use_returns_409_and_keeps_it()
    {
        // Stands in for Course and Promotion2, which are not in admin.sql.
        await using var connection = fixture.Connect();
        await connection.ExecuteAsync("""
            CREATE TABLE StatusUser (PublishStatus_pkid tinyint NOT NULL REFERENCES PublishStatus (pkid));
            INSERT INTO StatusUser VALUES (2);
            """);
        try
        {
            await AssertProblem(await _client.DeleteAsync($"{Url}/2"), HttpStatusCode.Conflict, "無法刪除");
            Assert.NotNull(await GetStatus(2));
        }
        finally
        {
            await connection.ExecuteAsync("DROP TABLE StatusUser");
        }
    }

    // ---- lookup ----

    [Fact]
    public async Task Lookup_returns_a_slim_ordered_list()
    {
        var json = await _client.GetStringAsync("/api/lookups/publish-statuses");
        var statuses = JsonSerializer.Deserialize<List<PublishStatusLookup>>(json, JsonSerializerOptions.Web);

        Assert.Equal([1, 2, 3], statuses!.Select(s => (int)s.Pkid));
        Assert.Equal("草稿", statuses![0].Description);
        Assert.DoesNotContain("isDraft", json);
    }
}
