using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using CMS.API.Models;
using Dapper;

namespace CMS.API.Tests;

public class CoursesApiTests(CmsApiFixture fixture) : IClassFixture<CmsApiFixture>, IAsyncLifetime
{
    private const string Url = "/api/courses";
    private readonly HttpClient _client = fixture.CreateClient();

    public Task InitializeAsync() => fixture.ResetDataAsync();

    public Task DisposeAsync() => Task.CompletedTask;

    /// <summary>A valid course; each test changes what it is about.</summary>
    private static CourseRequest Req(Action<CourseRequest>? edit = null)
    {
        var request = new CourseRequest
        {
            Title = "課程A",
            CourseId = "ABC-1",
            ProdCourseId = "ABC",
            FriendlyUrl = "abc",
            DisplayOrder = 5,
            PartnerPkid = 1,
            PublishStatusPkid = 2,
            ScheduleOn = new DateOnly(2026, 1, 1),
            ScheduleOff = new DateOnly(2036, 1, 1),
            Hour = 8,
            ListPrice = 1200,
            LearningCredit = 2.5m,
            CanRepeat = true,
        };
        edit?.Invoke(request);
        return request;
    }

    private async Task<Course> Add(Action<CourseRequest>? edit = null)
    {
        var response = await _client.PostAsJsonAsync(Url, Req(edit));
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<Course>())!;
    }

    private Task<Course?> GetCourse(int id) => _client.GetFromJsonAsync<Course>($"{Url}/{id}");

    private async Task<List<CourseListItem>> Search(object query) =>
        (await (await _client.PostAsJsonAsync($"{Url}/query", query)).Content
            .ReadFromJsonAsync<List<CourseListItem>>())!;

    private async Task<string> Ids(object query) =>
        string.Join(",", (await Search(query)).Select(c => c.CourseId));

    private static async Task AssertProblem(HttpResponseMessage response, HttpStatusCode status, string text)
    {
        Assert.Equal(status, response.StatusCode);
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Contains(text, body.GetProperty("detail").GetString());
    }

    /// <summary>Certification and job category pkids, e.g. "1,2/1".</summary>
    private static string Links(Course course) =>
        $"{string.Join(",", course.Certifications.Select(c => c.Pkid))}/{string.Join(",", course.JobCategories.Select(j => j.Pkid))}";

    private async Task<int> Count(string table)
    {
        await using var connection = fixture.Connect();
        return await connection.ExecuteScalarAsync<int>($"SELECT COUNT(*) FROM {table}");
    }

    private async Task Execute(string sql, object? parameters = null)
    {
        await using var connection = fixture.Connect();
        await connection.ExecuteAsync(sql, parameters);
    }

    // ---- list / filter ----

    [Fact]
    public async Task GetAll_returns_slim_items_by_display_order_then_newest_first_with_joined_names()
    {
        await Add(c => (c.CourseId, c.DisplayOrder) = ("A", 2));
        await Add(c => (c.CourseId, c.DisplayOrder, c.CourseGroupPkid, c.PartnerPkid, c.PublishStatusPkid) = ("B", 1, (short)1, (short)2, (byte)3));
        await Add(c => (c.CourseId, c.DisplayOrder) = ("C", 1));

        var raw = await (await _client.GetAsync(Url)).Content.ReadAsStringAsync();
        var items = JsonSerializer.Deserialize<List<CourseListItem>>(raw, JsonSerializerOptions.Web);

        Assert.Equal(["C", "B", "A"], items!.Select(c => c.CourseId));
        var b = items[1];
        Assert.Equal(
            ("恆逸Office商業應用", "轉職培訓", "已下架"),
            (b.Partner.Name, b.CourseGroup!.Description, b.PublishStatus.Description));
        Assert.Null(items[0].CourseGroup);
        Assert.Equal(("CompTIA", "上架中_100%"), (items[0].Partner.Name, items[0].PublishStatus.Description));
        Assert.Equal(
            (8, 1200m, 2.5m, true, new DateOnly(2026, 1, 1), new DateOnly(2036, 1, 1)),
            (items[0].Hour, items[0].ListPrice, items[0].LearningCredit, items[0].CanRepeat, items[0].ScheduleOn, items[0].ScheduleOff));

        var json = JsonDocument.Parse(raw).RootElement[0];
        foreach (var heavy in new[] { "outline", "objective", "friendlyUrl", "certifications", "jobCategories" })
            Assert.False(json.TryGetProperty(heavy, out _), heavy);
    }

    [Theory]
    [InlineData("標題甲", "T")]
    [InlineData("official-x", "O")]
    [InlineData("cid-x", "I")]
    [InlineData("prod-x", "P")]
    [InlineData("url-x", "U")]
    [InlineData("  標題  ", "T")]
    [InlineData("nothing", "")]
    [InlineData(null, "T,O,I,P,U")]
    [InlineData("  ", "T,O,I,P,U")]
    public async Task Keyword_searches_title_official_title_and_the_codes_and_url(string? keyword, string expected)
    {
        await Add(c => (c.CourseId, c.Title) = ("T", "標題甲"));
        await Add(c => (c.CourseId, c.OfficialTitle) = ("O", "Official-X Title"));
        await Add(c => c.CourseId = "I-cid-x");
        await Add(c => (c.CourseId, c.ProdCourseId) = ("P", "PROD-X"));
        await Add(c => (c.CourseId, c.FriendlyUrl) = ("U", "my-url-x"));

        var ids = (await Search(new { keyword })).Select(c => c.CourseId[..1]).Order();

        Assert.Equal(string.Join(",", expected.Split(',', StringSplitOptions.RemoveEmptyEntries).Order()), string.Join(",", ids));
    }

    [Theory]
    [InlineData("100%", "1")]
    [InlineData("a_c", "2")]
    [InlineData("[x]", "3")]
    public async Task Keyword_wildcards_match_literally(string keyword, string expected)
    {
        await Add(c => (c.CourseId, c.Title) = ("1", "打 100% 折"));
        await Add(c => (c.CourseId, c.Title) = ("2", "a_c"));
        await Add(c => (c.CourseId, c.Title) = ("3", "[x] 課"));
        await Add(c => (c.CourseId, c.Title) = ("4", "abc 100 xyz"));

        Assert.Equal(expected, await Ids(new { keyword }));
    }

    [Fact]
    public async Task Filters_select_by_reference_flag_and_inclusive_date_ranges()
    {
        await Add(c => (c.CourseId, c.DisplayOrder, c.PartnerPkid, c.CourseGroupPkid, c.PublishStatusPkid, c.CanRepeat, c.ScheduleOn, c.ScheduleOff) =
            ("A", 1, (short)1, (short)1, (byte)1, false, new DateOnly(2026, 1, 1), new DateOnly(2026, 6, 30)));
        await Add(c => (c.CourseId, c.DisplayOrder, c.PartnerPkid, c.CourseGroupPkid, c.PublishStatusPkid, c.CanRepeat, c.ScheduleOn, c.ScheduleOff) =
            ("B", 2, (short)2, (short)1, (byte)2, true, new DateOnly(2026, 3, 1), new DateOnly(2026, 12, 31)));
        await Add(c => (c.CourseId, c.DisplayOrder, c.PartnerPkid, c.CourseGroupPkid, c.PublishStatusPkid, c.CanRepeat, c.ScheduleOn, c.ScheduleOff) =
            ("C", 3, (short)2, null, (byte)2, true, new DateOnly(2026, 6, 30), new DateOnly(2027, 1, 1)));

        Assert.Equal("A,B,C", await Ids(new { }));
        Assert.Equal("B,C", await Ids(new { partnerPkid = 2 }));
        Assert.Equal("A,B", await Ids(new { courseGroupPkid = 1 }));
        Assert.Equal("B,C", await Ids(new { publishStatusPkid = 2 }));
        Assert.Equal("A", await Ids(new { canRepeat = false }));
        Assert.Equal("B,C", await Ids(new { canRepeat = true }));
        Assert.Equal("B,C", await Ids(new { scheduleOnFrom = "2026-03-01" }));
        Assert.Equal("A,B", await Ids(new { scheduleOnTo = "2026-03-01" }));
        Assert.Equal("B", await Ids(new { scheduleOnFrom = "2026-03-01", scheduleOnTo = "2026-06-29" }));
        Assert.Equal("A,B,C", await Ids(new { scheduleOffFrom = "2026-06-30" }));
        Assert.Equal("A,B", await Ids(new { scheduleOffTo = "2026-12-31" }));
        Assert.Equal("A", await Ids(new { scheduleOffTo = "2026-06-30", partnerPkid = 1 }));
        Assert.Equal("B", await Ids(new { partnerPkid = 2, courseGroupPkid = 1, canRepeat = true, keyword = "課程" }));
        Assert.Equal("", await Ids(new { partnerPkid = 1, publishStatusPkid = 2 }));
    }

    // ---- get ----

    [Fact]
    public async Task Get_returns_every_field_with_labelled_links_and_child_counts()
    {
        var created = await Add(c =>
        {
            c.OfficialTitle = "Official";
            c.CourseGroupPkid = 2;
            c.Material = "教材";
            c.Objective = "<p>目標</p>";
            c.Target = "對象";
            c.Prerequisites = "先備";
            c.Outline = "大綱\n第二行";
            c.TowardCertOrExam = "認證";
            c.Note = "備註";
            c.OtherInfo = "其他";
            c.CertificationPkids = [1, 2, 3];
            c.JobCategoryPkids = [2, 1];
        });
        await Execute("""
            INSERT INTO CourseFAQ (Course_pkid, Question, Answer, DisplayOrder) VALUES (@pkid, N'Q', N'A', 1), (@pkid, N'Q2', N'A2', 2);
            INSERT INTO HotCourse (DisplayOrder, Course_pkid, Enable) VALUES (1, @pkid, 1);
            INSERT INTO LinkDefinition (Name, LinkURL, Text) VALUES (N'n', N'u', N't');
            INSERT INTO CourseRelatedLink (Course_pkid, DisplayOrder, LinkDefinition_pkid)
                SELECT @pkid, 1, pkid FROM LinkDefinition;
            """, new { pkid = created.Pkid });

        var course = (await GetCourse(created.Pkid))!;

        Assert.Equal(
            ("課程A", "Official", "ABC-1", "ABC", "abc", 5, "教材", "<p>目標</p>", "對象", "先備", "大綱\n第二行", "認證", "備註", "其他"),
            (course.Title, course.OfficialTitle, course.CourseId, course.ProdCourseId, course.FriendlyUrl, course.DisplayOrder,
                course.Material, course.Objective, course.Target, course.Prerequisites, course.Outline, course.TowardCertOrExam,
                course.Note, course.OtherInfo));
        Assert.Equal(("CompTIA", "Oracle SQL/DB系列"), (course.Partner.Name, course.CourseGroup!.Description));
        Assert.Equal(
            ["MOS Expert", "A+", "Security+"],
            course.Certifications.Select(c => c.Title)); // by partner order, then title
        Assert.Equal(["恆逸Office商業應用", "CompTIA", "CompTIA"], course.Certifications.Select(c => c.PartnerName));
        Assert.Equal(["雲端技術", "資訊安全"], course.JobCategories.Select(j => j.Description));
        Assert.Equal((2, 1, 1), (course.FaqCount, course.RelatedLinkCount, course.HotCourseCount));
    }

    [Fact]
    public async Task Get_unknown_course_returns_404() =>
        await AssertProblem(await _client.GetAsync($"{Url}/999"), HttpStatusCode.NotFound, "999");

    // ---- add ----

    [Fact]
    public async Task Create_saves_the_course_and_its_links_trimmed_and_returns_it()
    {
        var response = await _client.PostAsJsonAsync(Url, Req(c =>
        {
            c.Pkid = 77; // ignored
            c.Title = "  新課程 ";
            c.CourseId = " NEW-1 ";
            c.ProdCourseId = " NEW ";
            c.FriendlyUrl = " new ";
            c.OfficialTitle = "   ";
            c.Outline = "";
            c.Note = " 備註 ";
            c.CertificationPkids = [1, 1, 2];
            c.JobCategoryPkids = [2, 2];
        }));

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var created = (await response.Content.ReadFromJsonAsync<Course>())!;
        Assert.NotEqual(77, created.Pkid);
        Assert.EndsWith($"{Url}/{created.Pkid}", response.Headers.Location!.ToString());
        Assert.Equal(("新課程", "NEW-1", "NEW", "new", null, null, "備註"),
            (created.Title, created.CourseId, created.ProdCourseId, created.FriendlyUrl, created.OfficialTitle, created.Outline, created.Note));
        Assert.Equal([1, 2], created.Certifications.Select(c => c.Pkid).Order());
        Assert.Equal([(short)2], created.JobCategories.Select(j => j.Pkid));
        Assert.Equal((2, 1), (await Count("CourseInCertification"), await Count("CourseJobCategories")));
        Assert.Equal(1, await Count("Course"));
    }

    [Fact]
    public async Task Create_keeps_the_numbers_exactly()
    {
        var created = await Add(c => (c.Hour, c.ListPrice, c.LearningCredit, c.DisplayOrder, c.CanRepeat) = (32767, 999999999m, 99999999.9m, -3, false));

        Assert.Equal((32767, 999999999m, 99999999.9m, -3, false), (created.Hour, created.ListPrice, created.LearningCredit, created.DisplayOrder, created.CanRepeat));
    }

    [Theory]
    [InlineData("ABC-1")]
    [InlineData("abc-1")] // the column is case-insensitive
    public async Task Create_with_a_taken_course_id_returns_409(string courseId)
    {
        await Add();

        await AssertProblem(
            await _client.PostAsJsonAsync(Url, Req(c => c.CourseId = courseId)),
            HttpStatusCode.Conflict, $"簡介代碼「{courseId}」已存在");

        Assert.Equal(1, await Count("Course"));
    }

    public static TheoryData<string, Action<CourseRequest>> InvalidEdits => new()
    {
        { "Title", c => c.Title = "" },
        { "Title", c => c.Title = "   " },
        { "Title", c => c.Title = new string('x', 201) },
        { "OfficialTitle", c => c.OfficialTitle = new string('x', 301) },
        { "CourseId", c => c.CourseId = "" },
        { "CourseId", c => c.CourseId = new string('x', 51) },
        { "CourseId", c => c.CourseId = "課程課程課程課程課程課程課程課程課程課程課程課程課程課程課程課程課程課程課程課程課程課程課程課程課" }, // 50 chars, 100 bytes
        { "CourseId", c => c.CourseId = "AI😀" },
        { "ProdCourseId", c => c.ProdCourseId = "" },
        { "ProdCourseId", c => c.ProdCourseId = new string('x', 51) },
        { "FriendlyUrl", c => c.FriendlyUrl = "" },
        { "FriendlyUrl", c => c.FriendlyUrl = new string('x', 101) },
        { "DisplayOrder", c => c.DisplayOrder = null },
        { "PartnerPkid", c => c.PartnerPkid = null },
        { "PublishStatusPkid", c => c.PublishStatusPkid = null },
        { "ScheduleOn", c => c.ScheduleOn = null },
        { "ScheduleOff", c => c.ScheduleOff = null },
        { "ScheduleOff", c => c.ScheduleOff = new DateOnly(2025, 12, 31) },
        { "Hour", c => c.Hour = null },
        { "Hour", c => c.Hour = -1 },
        { "Hour", c => c.Hour = 32768 },
        { "ListPrice", c => c.ListPrice = null },
        { "ListPrice", c => c.ListPrice = -1 },
        { "ListPrice", c => c.ListPrice = 1000000000 },
        { "ListPrice", c => c.ListPrice = 10.5m },
        { "LearningCredit", c => c.LearningCredit = null },
        { "LearningCredit", c => c.LearningCredit = -0.5m },
        { "LearningCredit", c => c.LearningCredit = 100000000 },
        { "LearningCredit", c => c.LearningCredit = 1.25m },
        { "CanRepeat", c => c.CanRepeat = null },
        { "Material", c => c.Material = new string('x', 501) },
        { "Objective", c => c.Objective = new string('x', 4001) },
        { "Target", c => c.Target = new string('x', 501) },
        { "Prerequisites", c => c.Prerequisites = new string('x', 4001) },
        { "Note", c => c.Note = new string('x', 4001) },
        { "OtherInfo", c => c.OtherInfo = new string('x', 4001) },
    };

    [Theory]
    [MemberData(nameof(InvalidEdits), DisableDiscoveryEnumeration = true)]
    public async Task Invalid_request_returns_400_for_the_field(string field, Action<CourseRequest> edit)
    {
        var existing = await Add(c => c.CourseId = "KEEP");
        foreach (var response in new[]
                 {
                     await _client.PostAsJsonAsync(Url, Req(c => { c.CourseId = "NEW"; edit(c); })),
                     await _client.PutAsJsonAsync(Url, Req(c => { c.Pkid = existing.Pkid; c.CourseId = "KEEP"; edit(c); })),
                 })
        {
            Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
            var body = await response.Content.ReadFromJsonAsync<JsonElement>();
            Assert.True(body.GetProperty("errors").TryGetProperty(field, out _), body.ToString());
        }

        Assert.Equal(1, await Count("Course"));
        Assert.Equal("課程A", (await GetCourse(existing.Pkid))!.Title);
    }

    [Fact]
    public async Task Required_fields_missing_from_the_body_return_400()
    {
        var response = await _client.PostAsJsonAsync(Url, new { });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var errors = (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("errors");
        foreach (var field in new[] { "Title", "CourseId", "ProdCourseId", "FriendlyUrl", "DisplayOrder", "PartnerPkid",
                     "PublishStatusPkid", "ScheduleOn", "ScheduleOff", "Hour", "ListPrice", "LearningCredit", "CanRepeat" })
            Assert.True(errors.TryGetProperty(field, out _), field);
    }

    [Theory]
    [InlineData("partner", "所選的原廠不存在")]
    [InlineData("group", "所選的課程群組不存在")]
    [InlineData("status", "所選的上架狀態不存在")]
    [InlineData("certification", "所選的認證不存在")]
    [InlineData("jobCategory", "所選的職務類別不存在")]
    public async Task Unknown_reference_returns_400_naming_it_and_saves_nothing(string which, string message)
    {
        var response = await _client.PostAsJsonAsync(Url, Req(c =>
        {
            c.CertificationPkids = [1];
            switch (which)
            {
                case "partner": c.PartnerPkid = 99; break;
                case "group": c.CourseGroupPkid = 99; break;
                case "status": c.PublishStatusPkid = 99; break;
                case "certification": c.CertificationPkids = [1, 99]; break;
                case "jobCategory": c.JobCategoryPkids = [99]; break;
            }
        }));

        await AssertProblem(response, HttpStatusCode.BadRequest, message);
        Assert.Equal((0, 0, 0), (await Count("Course"), await Count("CourseInCertification"), await Count("CourseJobCategories")));
    }

    // ---- edit ----

    [Fact]
    public async Task Update_changes_every_field_and_replaces_the_links()
    {
        var other = await Add(c => (c.CourseId, c.CertificationPkids, c.JobCategoryPkids) = ("OTHER", [1], [1]));
        var course = await Add(c => (c.CertificationPkids, c.JobCategoryPkids, c.Note) = ([1, 2], [1], "舊備註"));

        var response = await _client.PutAsJsonAsync(Url, Req(c =>
        {
            c.Pkid = course.Pkid;
            c.Title = " 改名 ";
            c.OfficialTitle = "官方";
            c.ProdCourseId = "XYZ";
            c.FriendlyUrl = "xyz";
            c.DisplayOrder = 9;
            c.PartnerPkid = 3;
            c.CourseGroupPkid = 3;
            c.PublishStatusPkid = 1;
            c.ScheduleOn = new DateOnly(2027, 2, 3);
            c.ScheduleOff = new DateOnly(2027, 2, 3);
            c.Hour = 0;
            c.ListPrice = 0;
            c.LearningCredit = 0;
            c.CanRepeat = false;
            c.Note = null;
            c.CertificationPkids = [3];
            c.JobCategoryPkids = [1, 2];
        }));

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        var saved = (await GetCourse(course.Pkid))!;
        Assert.Equal(("改名", "官方", "ABC-1", "XYZ", "xyz", 9, null), (saved.Title, saved.OfficialTitle, saved.CourseId, saved.ProdCourseId, saved.FriendlyUrl, saved.DisplayOrder, saved.Note));
        Assert.Equal((3, 3, 1, false), ((int)saved.Partner.Pkid, (int)saved.CourseGroup!.Pkid, (int)saved.PublishStatus.Pkid, saved.CanRepeat));
        Assert.Equal((new DateOnly(2027, 2, 3), 0, 0m), (saved.ScheduleOn, (int)saved.Hour, saved.ListPrice));
        Assert.Equal([3], saved.Certifications.Select(c => c.Pkid));
        Assert.Equal([(short)1, (short)2], saved.JobCategories.Select(j => j.Pkid));
        var untouched = (await GetCourse(other.Pkid))!;
        Assert.Equal("1/1", Links(untouched));
    }

    [Fact]
    public async Task Update_can_remove_the_group_and_all_links()
    {
        var course = await Add(c => (c.CourseGroupPkid, c.CertificationPkids, c.JobCategoryPkids) = ((short)1, [1], [1]));

        Assert.Equal(HttpStatusCode.NoContent,
            (await _client.PutAsJsonAsync(Url, Req(c => c.Pkid = course.Pkid))).StatusCode);

        var saved = (await GetCourse(course.Pkid))!;
        Assert.Null(saved.CourseGroup);
        Assert.Empty(saved.Certifications);
        Assert.Empty(saved.JobCategories);
    }

    [Fact]
    public async Task Update_with_another_course_id_returns_400_and_changes_nothing()
    {
        var course = await Add();

        var response = await _client.PutAsJsonAsync(Url, Req(c => (c.Pkid, c.CourseId, c.Title) = (course.Pkid, "ABC-2", "改")));

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.True(body.GetProperty("errors").TryGetProperty("CourseId", out _), body.ToString());
        var saved = (await GetCourse(course.Pkid))!;
        Assert.Equal(("ABC-1", "課程A"), (saved.CourseId, saved.Title));
    }

    [Fact]
    public async Task Update_trims_a_padded_stored_course_id()
    {
        await Execute("""
            INSERT INTO Course (Title, CourseId, ProdCourseId, FriendlyUrl, DisplayOrder, Partner_pkid,
                PublishStatus_pkid, ScheduleOn, ScheduleOff, Hour, ListPrice, LearningCredit, CanRepeat)
            VALUES (N'T', 'PAD-1  ', 'P', N'p', 1, 1, 2, '2026-01-01', '2036-01-01', 1, 1, 1, 0)
            """);
        var pkid = (await Search(new { })).Single().Pkid;

        var response = await _client.PutAsJsonAsync(Url, Req(c => (c.Pkid, c.CourseId) = (pkid, " PAD-1 ")));

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        await using var connection = fixture.Connect();
        Assert.Equal(5, await connection.ExecuteScalarAsync<int>("SELECT DATALENGTH(CourseId) FROM Course WHERE pkid = @pkid", new { pkid }));
    }

    [Fact]
    public async Task Update_unknown_course_returns_404() =>
        await AssertProblem(await _client.PutAsJsonAsync(Url, Req(c => c.Pkid = 999)), HttpStatusCode.NotFound, "999");

    [Fact]
    public async Task Update_with_an_unknown_reference_returns_400_and_rolls_everything_back()
    {
        var course = await Add(c => (c.CertificationPkids, c.JobCategoryPkids) = ([1], [1]));

        var response = await _client.PutAsJsonAsync(Url, Req(c =>
        {
            c.Pkid = course.Pkid;
            c.Title = "改";
            c.CertificationPkids = [2];
            c.JobCategoryPkids = [99];
        }));

        await AssertProblem(response, HttpStatusCode.BadRequest, "所選的職務類別不存在");
        var saved = (await GetCourse(course.Pkid))!;
        Assert.Equal(("課程A", "1/1"), (saved.Title, Links(saved)));
    }

    // ---- delete ----

    [Fact]
    public async Task Delete_removes_the_course_and_only_its_own_links()
    {
        var gone = await Add(c => (c.CourseId, c.CertificationPkids, c.JobCategoryPkids) = ("GONE", [1, 2], [1, 2]));
        var kept = await Add(c => (c.CourseId, c.CertificationPkids, c.JobCategoryPkids) = ("KEPT", [1], [2]));

        Assert.Equal(HttpStatusCode.NoContent, (await _client.DeleteAsync($"{Url}/{gone.Pkid}")).StatusCode);
        await AssertProblem(await _client.DeleteAsync($"{Url}/{gone.Pkid}"), HttpStatusCode.NotFound, $"{gone.Pkid}");

        Assert.Equal((1, 1, 1), (await Count("Course"), await Count("CourseInCertification"), await Count("CourseJobCategories")));
        Assert.Equal([1], (await GetCourse(kept.Pkid))!.Certifications.Select(c => c.Pkid));
        Assert.Equal(3, await Count("Certification")); // the certifications themselves stay
    }

    [Theory]
    [InlineData("INSERT INTO CourseFAQ (Course_pkid, Question, Answer, DisplayOrder) VALUES (@pkid, N'Q', N'A', 1), (@pkid, N'Q2', N'A', 2)", "2 則問答")]
    [InlineData("INSERT INTO HotCourse (DisplayOrder, Course_pkid, Enable) VALUES (1, @pkid, 1)", "1 個熱門課程設定")]
    [InlineData("""
        INSERT INTO LinkDefinition (Name, LinkURL, Text) VALUES (N'n', N'u', N't');
        INSERT INTO CourseRelatedLink (Course_pkid, DisplayOrder, LinkDefinition_pkid) SELECT @pkid, 1, pkid FROM LinkDefinition
        """, "1 個相關連結")]
    public async Task Delete_is_refused_with_409_while_faq_links_or_hot_course_rows_exist(string insert, string counted)
    {
        var course = await Add(c => (c.CourseId, c.CertificationPkids, c.JobCategoryPkids) = ("BUSY", [1], [1]));
        await Execute(insert, new { pkid = course.Pkid });

        await AssertProblem(await _client.DeleteAsync($"{Url}/{course.Pkid}"), HttpStatusCode.Conflict, "BUSY 課程A");
        await AssertProblem(await _client.DeleteAsync($"{Url}/{course.Pkid}"), HttpStatusCode.Conflict, $"」仍有 {counted}");

        Assert.Equal((1, 1, 1), (await Count("Course"), await Count("CourseInCertification"), await Count("CourseJobCategories")));
    }

    [Fact]
    public async Task Delete_neither_checks_nor_removes_recommendation_rows()
    {
        var course = await Add(c => c.CourseId = "REC-1");
        await Execute("INSERT INTO CourseRecomm (CourseId, RecommCourseId, CourseOrder) VALUES ('REC-1', 'OTHER', 1), ('OTHER', 'REC-1', 2)");

        Assert.Equal(HttpStatusCode.NoContent, (await _client.DeleteAsync($"{Url}/{course.Pkid}")).StatusCode);

        Assert.Equal(2, await Count("CourseRecomm"));
    }

    // ---- lookups ----

    [Fact]
    public async Task Certification_lookup_lists_labels_by_partner_order_then_title()
    {
        var items = await _client.GetFromJsonAsync<List<CertificationLookup>>("/api/lookups/certifications");

        Assert.Equal(
            [("恆逸Office商業應用", "MOS Expert"), ("CompTIA", "A+"), ("CompTIA", "Security+")],
            items!.Select(c => (c.PartnerName, c.Title)));
    }

    [Fact]
    public async Task Job_category_lookup_lists_by_pkid()
    {
        var items = await _client.GetFromJsonAsync<List<JobCategoryLookup>>("/api/lookups/job-categories");

        Assert.Equal([(1, "雲端技術"), (2, "資訊安全")], items!.Select(j => ((int)j.Pkid, j.Description)));
    }
}
