using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using CMS.API.Models;
using Dapper;

namespace CMS.API.Tests;

public class PartnersApiTests(CmsApiFixture fixture) : IClassFixture<CmsApiFixture>, IAsyncLifetime
{
    private const string Url = "/api/partners";
    private readonly HttpClient _client = fixture.CreateClient();

    public Task InitializeAsync() => fixture.ResetDataAsync();

    public Task DisposeAsync() => Task.CompletedTask;

    private static PartnerRequest NewPartner(short pkid = 0) => new()
    {
        Pkid = pkid,
        Name = "Fortinet資安",
        AppKey = "Fortinet",
        NameOnPartnerMenu = "Fortinet資安專家認證課程",
        NameOnCourseDetailPage = "Fortinet",
        DisplayOrder = 0,
        ImageFilename = "Fortinet.png",
    };

    private Task<Partner?> GetPartner(int id) => _client.GetFromJsonAsync<Partner>($"{Url}/{id}");

    private static async Task AssertProblem(HttpResponseMessage response, HttpStatusCode status, string text)
    {
        Assert.Equal(status, response.StatusCode);
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Contains(text, body.GetProperty("detail").GetString());
    }

    // ---- list / filter ----

    [Fact]
    public async Task GetAll_returns_partners_by_display_order_then_pkid()
    {
        var partners = await _client.GetFromJsonAsync<List<Partner>>(Url);

        Assert.Equal([2, 3, 1], partners!.Select(p => (int)p.Pkid));
        var comptia = partners![2];
        Assert.Equal(
            ("CompTIA", "CompTIA", "CompTIA 認證", "CompTIA", 3, "CompTIA.png"),
            (comptia.Name, comptia.AppKey, comptia.NameOnPartnerMenu, comptia.NameOnCourseDetailPage,
                comptia.DisplayOrder, comptia.ImageFilename));
        Assert.Null(partners[0].ImageFilename);
    }

    [Theory]
    [InlineData(null, "2,3,1")]
    [InlineData("  ", "2,3,1")]
    [InlineData("comptia", "1")]      // Name and AppKey, case-insensitive
    [InlineData("轉職培訓", "3")]       // AppKey and NameOnPartnerMenu (varchar column)
    [InlineData("認證", "1")]          // NameOnPartnerMenu
    [InlineData("Office商業", "2")]    // NameOnCourseDetailPage
    [InlineData(".svg", "3")]          // ImageFilename
    [InlineData("%", "3")]             // wildcards are literals
    [InlineData("_", "3")]
    [InlineData("nothing", "")]
    public async Task Query_filters_by_keyword(string? keyword, string expected)
    {
        var response = await _client.PostAsJsonAsync($"{Url}/query", new PartnerQuery { Keyword = keyword });

        response.EnsureSuccessStatusCode();
        var partners = await response.Content.ReadFromJsonAsync<List<Partner>>();
        Assert.Equal(expected, string.Join(",", partners!.Select(p => p.Pkid)));
    }

    // ---- view ----

    [Fact]
    public async Task Get_returns_the_partner() => Assert.Equal("轉職培訓", (await GetPartner(3))!.AppKey);

    [Theory]
    [InlineData(99)]
    [InlineData(40000)] // outside smallint
    public async Task Get_unknown_partner_returns_404(int id) =>
        await AssertProblem(await _client.GetAsync($"{Url}/{id}"), HttpStatusCode.NotFound, $"{id}");

    // ---- add ----

    [Fact]
    public async Task Create_assigns_a_new_pkid_and_trims_the_text()
    {
        var request = NewPartner(pkid: 1); // ignored
        request.Name = "  Fortinet資安 ";
        request.AppKey = " 資安專家課 "; // 10 bytes once trimmed
        request.ImageFilename = "   ";

        var response = await _client.PostAsJsonAsync(Url, request);

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var created = await response.Content.ReadFromJsonAsync<Partner>();
        Assert.Equal(4, created!.Pkid);
        Assert.EndsWith($"{Url}/4", response.Headers.Location!.ToString());
        var saved = await GetPartner(4);
        Assert.Equal(("Fortinet資安", "資安專家課", null), (saved!.Name, saved.AppKey, saved.ImageFilename));
        Assert.Equal("CompTIA", (await GetPartner(1))!.Name);
    }

    public static TheoryData<string, object> InvalidRequests => new()
    {
        { "Name", new { appKey = "k", nameOnPartnerMenu = "m", nameOnCourseDetailPage = "d", displayOrder = 0 } },
        { "Name", new { name = " ", appKey = "k", nameOnPartnerMenu = "m", nameOnCourseDetailPage = "d", displayOrder = 0 } },
        { "Name", new { name = new string('x', 51), appKey = "k", nameOnPartnerMenu = "m", nameOnCourseDetailPage = "d", displayOrder = 0 } },
        { "AppKey", new { name = "n", nameOnPartnerMenu = "m", nameOnCourseDetailPage = "d", displayOrder = 0 } },
        { "AppKey", new { name = "n", appKey = "12345678901", nameOnPartnerMenu = "m", nameOnCourseDetailPage = "d", displayOrder = 0 } },
        { "AppKey", new { name = "n", appKey = "資安專家課程", nameOnPartnerMenu = "m", nameOnCourseDetailPage = "d", displayOrder = 0 } }, // 12 bytes
        { "AppKey", new { name = "n", appKey = "AI😀", nameOnPartnerMenu = "m", nameOnCourseDetailPage = "d", displayOrder = 0 } },
        { "AppKey", new { name = "n", appKey = "简体", nameOnPartnerMenu = "m", nameOnCourseDetailPage = "d", displayOrder = 0 } },
        { "NameOnPartnerMenu", new { name = "n", appKey = "k", nameOnPartnerMenu = new string('x', 201), nameOnCourseDetailPage = "d", displayOrder = 0 } },
        { "NameOnCourseDetailPage", new { name = "n", appKey = "k", nameOnPartnerMenu = "m", displayOrder = 0 } },
        { "DisplayOrder", new { name = "n", appKey = "k", nameOnPartnerMenu = "m", nameOnCourseDetailPage = "d" } },
        { "ImageFilename", new { name = "n", appKey = "k", nameOnPartnerMenu = "m", nameOnCourseDetailPage = "d", displayOrder = 0, imageFilename = new string('x', 51) } },
        { "ImageFilename", new { name = "n", appKey = "k", nameOnPartnerMenu = "m", nameOnCourseDetailPage = "d", displayOrder = 0, imageFilename = "圖片😀.png" } },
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

        Assert.Equal(3, (await _client.GetFromJsonAsync<List<Partner>>(Url))!.Count);
    }

    // ---- edit ----

    [Fact]
    public async Task Update_changes_only_the_given_partner()
    {
        var request = NewPartner(pkid: 2);
        request.ImageFilename = null;

        Assert.Equal(HttpStatusCode.NoContent, (await _client.PutAsJsonAsync(Url, request)).StatusCode);

        var saved = await GetPartner(2);
        Assert.Equal(
            ("Fortinet資安", "Fortinet", "Fortinet資安專家認證課程", "Fortinet", 0, null),
            (saved!.Name, saved.AppKey, saved.NameOnPartnerMenu, saved.NameOnCourseDetailPage,
                saved.DisplayOrder, saved.ImageFilename));
        Assert.Equal("CompTIA", (await GetPartner(1))!.Name);
    }

    [Fact]
    public async Task Update_unknown_partner_returns_404() =>
        await AssertProblem(await _client.PutAsJsonAsync(Url, NewPartner(99)), HttpStatusCode.NotFound, "99");

    // ---- delete ----

    [Fact]
    public async Task Delete_removes_an_unused_partner()
    {
        Assert.Equal(HttpStatusCode.NoContent, (await _client.DeleteAsync($"{Url}/3")).StatusCode);
        await AssertProblem(await _client.DeleteAsync($"{Url}/3"), HttpStatusCode.NotFound, "3");
    }

    [Theory]
    [InlineData("""
        INSERT INTO Course (Title, CourseId, ProdCourseId, FriendlyUrl, DisplayOrder, Partner_pkid,
            PublishStatus_pkid, ScheduleOn, ScheduleOff, Hour, ListPrice, LearningCredit, CanRepeat)
        VALUES (N'C', 'C', 'C', N'c', 1, 1, 2, '2026-01-01', '2036-01-01', 1, 1, 1, 0)
        """)]
    [InlineData("INSERT INTO Certification (Partner_pkid, Title) VALUES (1, N'Security+')")]
    [InlineData("""
        INSERT INTO CourseGroup (Description) VALUES (N'G');
        INSERT INTO PartnerCourseGroup (Partner_pkid, CourseGroup_pkid, DisplayOrder, Description)
        VALUES (1, SCOPE_IDENTITY(), 1, N'G')
        """)]
    public async Task Delete_partner_in_use_returns_409_and_keeps_it(string useSql)
    {
        await using (var connection = fixture.Connect())
            await connection.ExecuteAsync(useSql);

        await AssertProblem(await _client.DeleteAsync($"{Url}/1"), HttpStatusCode.Conflict, "「CompTIA」仍被");
        Assert.NotNull(await GetPartner(1));
    }

    // ---- lookup ----

    [Fact]
    public async Task Lookup_returns_a_slim_list_by_display_order()
    {
        var json = await _client.GetStringAsync("/api/lookups/partners");
        var partners = JsonSerializer.Deserialize<List<PartnerLookup>>(json, JsonSerializerOptions.Web);

        Assert.Equal([2, 3, 1], partners!.Select(p => (int)p.Pkid));
        Assert.Equal("恆逸Office商業應用", partners![0].Name);
        Assert.DoesNotContain("appKey", json);
    }
}
