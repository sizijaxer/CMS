using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using CMS.API.Models;
using Dapper;

namespace CMS.API.Tests;

public class RowAuditsApiTests(CmsApiFixture fixture) : IClassFixture<CmsApiFixture>, IAsyncLifetime
{
    private const string Url = "/api/row-audits";
    private readonly HttpClient _client = fixture.CreateClient();

    public async Task InitializeAsync()
    {
        await fixture.ResetDataAsync();
        await using var connection = fixture.Connect();
        // Inserted out of order. Rows 1 and 3 share a DateTime, so pkid decides; the rest belong to other records.
        await connection.ExecuteAsync("""
            INSERT INTO RowAudit (TableName, UserName, PrimaryKeyValues, ActionType, ActionDesc, [DateTime]) VALUES
                ('Course', N'Helen', N'12', 'Update', 'Title', '2026-06-04 14:30:00'),
                ('Course', N'Miles', N'12', 'Insert', 'SEC101', '2026-06-01 09:00:00'),
                ('Course', N'Helen', N'12', 'Update', 'Note,CanRepeat', '2026-06-04 14:30:00'),
                ('Course', N'Helen', N'120', 'Insert', 'Other course', '2026-06-05 10:00:00'),
                ('Partner', N'Helen', N'12', 'Insert', 'Same pkid, other table', '2026-06-05 10:00:00');
            """);
    }

    public Task DisposeAsync() => Task.CompletedTask;

    private Task<List<RowAuditRecord>?> History(string tableName, int pkid) =>
        _client.GetFromJsonAsync<List<RowAuditRecord>>($"{Url}?tableName={tableName}&pkid={pkid}");

    [Fact]
    public async Task Get_returns_only_the_records_rows_newest_first()
    {
        var rows = await History("Course", 12);

        Assert.Equal(
            ["Note,CanRepeat", "Title", "SEC101"],
            rows!.Select(r => r.ActionDesc));
        var latest = rows![0];
        Assert.Equal(new DateTime(2026, 6, 4, 14, 30, 0), latest.DateTime);
        Assert.Equal("Helen", latest.UserName);
        Assert.Equal("Update", latest.ActionType);
    }

    [Fact]
    public async Task Get_returns_only_the_four_history_fields()
    {
        var body = await _client.GetFromJsonAsync<JsonElement>($"{Url}?tableName=Partner&pkid=12");

        Assert.Equal(
            ["dateTime", "userName", "actionType", "actionDesc"],
            body.EnumerateArray().Single().EnumerateObject().Select(p => p.Name));
    }

    [Fact]
    public async Task Get_is_empty_for_a_record_without_history_or_an_unknown_table()
    {
        Assert.Empty((await History("Course", 99))!);
        Assert.Empty((await History("NoSuchTable", 12))!);
    }

    [Theory]
    [InlineData("?pkid=12", "tableName 為必填")]
    [InlineData("?tableName=Course", "pkid 為必填")]
    public async Task Get_without_table_or_pkid_is_400(string query, string message)
    {
        var response = await _client.GetAsync(Url + query);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Contains(message, await response.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task Get_shows_the_rows_a_save_writes()
    {
        var request = new PartnerRequest
        {
            Pkid = 2, Name = "恆逸Office", AppKey = "Office", NameOnPartnerMenu = "恆逸Office商業應用",
            NameOnCourseDetailPage = "Office商業應用", DisplayOrder = 1,
        };
        Assert.Equal(HttpStatusCode.NoContent, (await _client.PutAsJsonAsync("/api/partners", request)).StatusCode);

        var row = Assert.Single((await History("Partner", 2))!);
        Assert.Equal(("Helen", "Update", "Name"), (row.UserName, row.ActionType, row.ActionDesc));
    }
}
