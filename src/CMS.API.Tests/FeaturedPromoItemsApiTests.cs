using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using CMS.API.Models;
using Dapper;

namespace CMS.API.Tests;

public class FeaturedPromoItemsApiTests(CmsApiFixture fixture) : IClassFixture<CmsApiFixture>, IAsyncLifetime
{
    private const string Url = "/api/featured-promo-items";
    private static readonly DateOnly Monday = new(2026, 3, 16);
    private readonly HttpClient _client = fixture.CreateClient();

    public async Task InitializeAsync()
    {
        await fixture.ResetDataAsync();
        await using var connection = fixture.Connect();
        await connection.ExecuteAsync("""
            SET IDENTITY_INSERT TrainingCenter ON;
            INSERT INTO TrainingCenter (pkid, Name, DisplayOrder, AppKey, City, Address, PhoneNumber, FaxNumber, Transportation,
                MapImageFilename, CourseRegistrationEmail, SeminarRegistrationEmail, ServiceEmail, IsDefault, TestCenterAddress,
                TestCenterPhone, TestCenterFax, PrometricCode, VueCode, CorporateSalesPhone, SkillTrainingFax, MarketingPhone,
                SalesEmail, RetainEmailAddress, CustomerServiceExt)
            SELECT pkid, Name, DisplayOrder, '', '', '', '', '', '', '', '', '', '', 0, '', '', '', '', '', '', '', '', '', '', ''
            FROM (VALUES (1, N'台北', 2), (2, N'新竹', 3), (3, N'線上研討會', 1)) v (pkid, Name, DisplayOrder);
            SET IDENTITY_INSERT TrainingCenter OFF;

            SET IDENTITY_INSERT Promotion2 ON;
            INSERT INTO Promotion2 (pkid, PublishStatus_pkid, ObjectId, PromoCode, Topic, Description, DisplayOrder, ScheduleOn, ScheduleOff)
            SELECT pkid, 2, NEWID(), PromoCode, N'活動' + PromoCode, N'', 1, '2026-01-01', '2026-12-31'
            FROM (VALUES (1, N'251211_GoogleAI'), (2, N'GoogleAI'), (3, N'20251215_n8n'), (4, N'GoogleAI_100%')) v (pkid, PromoCode);
            SET IDENTITY_INSERT Promotion2 OFF;
            """);
    }

    public Task DisposeAsync() => Task.CompletedTask;

    private static FeaturedPromoItemCreateRequest Req(
        DateOnly? date = null, byte slot = 1, short center = 1, int promotion = 1, string topic = "主題") => new()
    {
        ScheduleOn = date ?? Monday,
        TrainingCenterPkid = center,
        Slot = slot,
        PromotionPkid = promotion,
        Topic = topic,
        Description = "說明",
    };

    private async Task<FeaturedPromoItem> Add(
        DateOnly? date = null, byte slot = 1, short center = 1, int promotion = 1, string topic = "主題")
    {
        var response = await _client.PostAsJsonAsync(Url, Req(date, slot, center, promotion, topic));
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<FeaturedPromoItem>())!;
    }

    private async Task<List<FeaturedPromoItem>> Search(DateOnly weekOf, short center = 1)
    {
        var response = await _client.PostAsJsonAsync(
            $"{Url}/query", new FeaturedPromoItemQuery { TrainingCenterPkid = center, WeekOf = weekOf });
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<List<FeaturedPromoItem>>())!;
    }

    /// <summary>The Monday's slots and topics, e.g. "1A 2B".</summary>
    private async Task<string> Slots(short center = 1) =>
        string.Join(" ", (await Search(Monday, center)).Where(i => i.ScheduleOn == Monday).Select(i => $"{i.Slot}{i.Topic}"));

    private Task<HttpResponseMessage> Move(int id, object slot) =>
        _client.PutAsJsonAsync($"{Url}/{id}/slot", new { slot });

    private async Task<string> PromoCodes(string? keyword) =>
        string.Join(",", (await _client.GetFromJsonAsync<List<PromotionLookup>>(
            $"/api/lookups/promotions?promoCode={Uri.EscapeDataString(keyword ?? "")}"))!.Select(p => p.PromoCode));

    private static async Task AssertProblem(HttpResponseMessage response, HttpStatusCode status, string text)
    {
        Assert.Equal(status, response.StatusCode);
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Contains(text, body.GetProperty("detail").GetString());
    }

    // ---- query ----

    [Theory]
    [InlineData("2026-03-16")] // Monday
    [InlineData("2026-03-18")]
    [InlineData("2026-03-22")] // Sunday belongs to the week that started on Monday
    public async Task Query_returns_monday_to_sunday_of_the_week_holding_the_date(string weekOf)
    {
        await Add(Monday.AddDays(-1), topic: "週日前");
        await Add(Monday.AddDays(7), topic: "下週一");
        await Add(Monday.AddDays(6), topic: "週日");
        await Add(Monday, slot: 2, topic: "週一-2");
        await Add(Monday, slot: 1, topic: "週一-1");

        var items = await Search(DateOnly.Parse(weekOf));

        Assert.Equal(["週一-1", "週一-2", "週日"], items.Select(i => i.Topic)); // by date, then slot
    }

    [Fact]
    public async Task Query_returns_only_the_training_center()
    {
        await Add(center: 1, topic: "台北");
        await Add(center: 2, topic: "新竹");

        Assert.Equal("台北", Assert.Single(await Search(Monday, 1)).Topic);
        Assert.Equal("新竹", Assert.Single(await Search(Monday, 2)).Topic);
        Assert.Empty(await Search(Monday, 3));
    }

    [Fact]
    public async Task Query_looks_up_the_promo_code()
    {
        await Add(promotion: 3);

        var item = Assert.Single(await Search(Monday));

        Assert.Equal((3, "20251215_n8n", "主題", "說明"), (item.PromotionPkid, item.PromoCode, item.Topic, item.Description));
    }

    [Theory]
    [InlineData("""{"weekOf":"2026-03-16"}""", "訓練中心為必填")]
    [InlineData("""{"trainingCenterPkid":1}""", "週次日期為必填")]
    public async Task Query_requires_the_center_and_the_week(string json, string message)
    {
        var response = await _client.PostAsync(
            $"{Url}/query", new StringContent(json, System.Text.Encoding.UTF8, "application/json"));

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Contains(message, body.GetProperty("errors").EnumerateObject().SelectMany(e => e.Value.EnumerateArray()).Select(e => e.GetString()));
    }

    [Fact]
    public async Task Query_accepts_the_last_week_of_the_calendar() => Assert.Empty(await Search(DateOnly.MaxValue));

    // ---- lookups ----

    [Fact]
    public async Task Training_centers_come_in_display_order()
    {
        var centers = await _client.GetFromJsonAsync<List<TrainingCenterLookup>>("/api/lookups/training-centers");

        Assert.Equal(["3 線上研討會", "1 台北", "2 新竹"], centers!.Select(c => $"{c.Pkid} {c.Name}"));
    }

    [Theory]
    [InlineData("n8n", "20251215_n8n")]
    [InlineData(" googleai ", "GoogleAI,GoogleAI_100%,251211_GoogleAI")] // exact match first, then newest
    [InlineData("%", "GoogleAI_100%")] // a literal
    [InlineData("nope", "")]
    [InlineData(null, "GoogleAI_100%,20251215_n8n,GoogleAI,251211_GoogleAI")]
    public async Task Promotions_are_looked_up_by_promo_code(string? keyword, string expected) =>
        Assert.Equal(expected, await PromoCodes(keyword));

    [Fact]
    public async Task Promotion_lookup_returns_the_pkid_and_at_most_20_rows_with_the_exact_match()
    {
        await using (var connection = fixture.Connect())
            await connection.ExecuteAsync("""
                INSERT INTO Promotion2 (PublishStatus_pkid, ObjectId, PromoCode, Topic, Description, DisplayOrder, ScheduleOn, ScheduleOff)
                SELECT TOP 30 2, NEWID(), CONCAT(N'GoogleAI-', ROW_NUMBER() OVER (ORDER BY object_id)), N'', N'', 1, '2026-01-01', '2026-12-31'
                FROM sys.all_objects
                """);

        var found = await _client.GetFromJsonAsync<List<PromotionLookup>>("/api/lookups/promotions?promoCode=GoogleAI");

        Assert.Equal(20, found!.Count);
        Assert.Equal((2, "GoogleAI", "活動GoogleAI"), (found[0].Pkid, found[0].PromoCode, found[0].Topic));
    }

    // ---- create ----

    [Fact]
    public async Task Create_saves_the_item_and_trims_the_text()
    {
        var response = await _client.PostAsJsonAsync(Url, Req(slot: 3, center: 2, promotion: 2, topic: "  AI  "));

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var created = await _client.GetFromJsonAsync<FeaturedPromoItem>(response.Headers.Location);
        Assert.Equal(
            (Monday, (short)2, (byte)3, 2, "GoogleAI", "AI"),
            (created!.ScheduleOn, created.TrainingCenterPkid, created.Slot, created.PromotionPkid, created.PromoCode, created.Topic));
    }

    [Fact]
    public async Task Create_in_a_taken_slot_is_409()
    {
        await Add(topic: "A");

        await AssertProblem(
            await _client.PostAsJsonAsync(Url, Req(topic: "B")), HttpStatusCode.Conflict, "2026/03/16 的版位 1 已有資料");
        Assert.Equal("1A", await Slots());
    }

    [Theory]
    [InlineData(1, 99, "所選的 PromoCode 不存在")]
    [InlineData(99, 1, "所選的訓練中心不存在")]
    public async Task Create_with_an_unknown_reference_is_400(short center, int promotion, string message) =>
        await AssertProblem(
            await _client.PostAsJsonAsync(Url, Req(center: center, promotion: promotion)), HttpStatusCode.BadRequest, message);

    public static TheoryData<string, object?, string> InvalidFields => new()
    {
        { "scheduleOn", null, "上稿日期為必填" },
        { "trainingCenterPkid", null, "訓練中心為必填" },
        { "slot", null, "版位為必填" },
        { "slot", 0, "版位必須是 1 到 3" },
        { "slot", 4, "版位必須是 1 到 3" },
        { "promotionPkid", null, "PromoCode 為必填" },
        { "topic", " ", "主題為必填" },
        { "topic", new string('x', 101), "主題不可超過 100 字" },
        { "description", "", "說明為必填" },
        { "description", new string('x', 301), "說明不可超過 300 字" },
    };

    [Theory]
    [MemberData(nameof(InvalidFields))]
    public async Task Create_rejects_an_invalid_field(string field, object? value, string message)
    {
        var body = new Dictionary<string, object?>
        {
            ["scheduleOn"] = "2026-03-16", ["trainingCenterPkid"] = 1, ["slot"] = 1,
            ["promotionPkid"] = 1, ["topic"] = "主題", ["description"] = "說明", [field] = value,
        };

        var response = await _client.PostAsJsonAsync(Url, body);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var errors = (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("errors");
        Assert.Equal([message], errors.EnumerateObject().SelectMany(e => e.Value.EnumerateArray()).Select(e => e.GetString()));
        Assert.Empty(await Search(Monday));
    }

    // ---- update ----

    [Fact]
    public async Task Update_changes_the_content_but_not_the_date_center_or_slot()
    {
        var item = await Add(slot: 2);

        var response = await _client.PutAsJsonAsync(Url, new
        {
            item.Pkid, promotionPkid = 3, topic = " 新主題 ", description = "新說明",
            scheduleOn = "2030-01-01", trainingCenterPkid = 2, slot = 3, // ignored
        });

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        var saved = Assert.Single(await Search(Monday));
        Assert.Equal(
            (item.Pkid, (byte)2, "20251215_n8n", "新主題", "新說明"),
            (saved.Pkid, saved.Slot, saved.PromoCode, saved.Topic, saved.Description));
    }

    [Fact]
    public async Task Update_with_an_unknown_promotion_or_blank_text_is_400()
    {
        var item = await Add();

        await AssertProblem(
            await _client.PutAsJsonAsync(Url, new { item.Pkid, promotionPkid = 99, topic = "x", description = "x" }),
            HttpStatusCode.BadRequest, "所選的 PromoCode 不存在");
        var blank = await _client.PutAsJsonAsync(Url, new { item.Pkid, promotionPkid = 1, topic = " ", description = "x" });
        Assert.Equal(HttpStatusCode.BadRequest, blank.StatusCode);
        Assert.Equal("1主題", await Slots());
    }

    // ---- move ----

    [Fact]
    public async Task Move_to_an_empty_slot_moves_only_the_item()
    {
        var a = await Add(slot: 1, topic: "A");

        Assert.Equal(HttpStatusCode.NoContent, (await Move(a.Pkid, 2)).StatusCode);

        Assert.Equal("2A", await Slots());
    }

    [Fact]
    public async Task Move_writes_an_audit_Update_row_for_each_row_whose_slot_changed()
    {
        var a = await Add(slot: 1, topic: "A");
        var b = await Add(slot: 2, topic: "B");
        await Add(slot: 3, topic: "C");

        Assert.Equal(HttpStatusCode.NoContent, (await Move(b.Pkid, 1)).StatusCode); // swaps A and B
        Assert.Equal(HttpStatusCode.NoContent, (await Move(b.Pkid, 1)).StatusCode); // already there: no change

        await using var connection = fixture.Connect();
        var updates = await connection.QueryAsync<(string PrimaryKeyValues, string ActionDesc)>(
            "SELECT PrimaryKeyValues, ActionDesc FROM RowAudit WHERE ActionType = 'Update' ORDER BY pkid");
        Assert.Equal([(b.Pkid.ToString(), "Slot"), (a.Pkid.ToString(), "Slot")], updates);
    }

    [Fact]
    public async Task Move_to_a_taken_slot_swaps_the_two_and_leaves_other_days_and_centers()
    {
        await Add(slot: 1, topic: "A");
        var b = await Add(slot: 2, topic: "B");
        await Add(slot: 3, topic: "C");
        await Add(slot: 1, center: 2, topic: "X");
        await Add(Monday.AddDays(1), slot: 1, topic: "Y");

        Assert.Equal(HttpStatusCode.NoContent, (await Move(b.Pkid, 1)).StatusCode); // up
        Assert.Equal("1B 2A 3C", await Slots());

        Assert.Equal(HttpStatusCode.NoContent, (await Move(b.Pkid, 2)).StatusCode); // and down again
        Assert.Equal("1A 2B 3C", await Slots());
        Assert.Equal("1X", await Slots(2));
        Assert.Equal((byte)1, (await Search(Monday)).Single(i => i.Topic == "Y").Slot);
    }

    [Fact]
    public async Task Move_outside_slots_1_to_3_is_400()
    {
        var item = await Add();

        Assert.Equal(HttpStatusCode.BadRequest, (await Move(item.Pkid, 0)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await Move(item.Pkid, 4)).StatusCode);
        Assert.Equal("1主題", await Slots());
    }

    // ---- delete, not found ----

    [Fact]
    public async Task Delete_removes_only_the_item()
    {
        var a = await Add(slot: 1, topic: "A");
        await Add(slot: 2, topic: "B");

        Assert.Equal(HttpStatusCode.NoContent, (await _client.DeleteAsync($"{Url}/{a.Pkid}")).StatusCode);

        Assert.Equal("2B", await Slots());
    }

    [Fact]
    public async Task An_unknown_item_is_404()
    {
        foreach (var response in new[]
                 {
                     await _client.GetAsync($"{Url}/99"),
                     await _client.PutAsJsonAsync(Url, new { pkid = 99, promotionPkid = 1, topic = "x", description = "x" }),
                     await Move(99, 2),
                     await _client.DeleteAsync($"{Url}/99"),
                 })
            await AssertProblem(response, HttpStatusCode.NotFound, "找不到上稿資料「99」");
    }
}
