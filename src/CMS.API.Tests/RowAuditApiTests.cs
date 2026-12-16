using System.Net;
using System.Net.Http.Json;
using CMS.API.Models;
using Dapper;

namespace CMS.API.Tests;

/// <summary>
/// The RowAudit rows the repositories write, seen through the API: Partner on every path, plus the cases other
/// repositories handle differently. The fixture's token names Helen.
/// </summary>
public class RowAuditApiTests(CmsApiFixture fixture) : IClassFixture<CmsApiFixture>, IAsyncLifetime
{
    private readonly HttpClient _client = fixture.CreateClient();

    public Task InitializeAsync() => fixture.ResetDataAsync();

    public Task DisposeAsync() => Task.CompletedTask;

    private sealed record Audit(string TableName, string UserName, string PrimaryKeyValues, string ActionType, string? ActionDesc);

    private async Task<List<Audit>> AuditRows()
    {
        await using var connection = fixture.Connect();
        return (await connection.QueryAsync<Audit>(
            "SELECT TableName, UserName, PrimaryKeyValues, ActionType, ActionDesc FROM RowAudit ORDER BY pkid")).AsList();
    }

    /// <summary>Partner 2 as seeded, ready to change.</summary>
    private static PartnerRequest Partner2() => new()
    {
        Pkid = 2,
        Name = "恆逸Office商業應用",
        AppKey = "Office",
        NameOnPartnerMenu = "恆逸Office商業應用",
        NameOnCourseDetailPage = "Office商業應用",
        DisplayOrder = 1,
    };

    // ---- Partner ----

    [Fact]
    public async Task Partner_insert_writes_an_Insert_row_with_the_first_string_column()
    {
        var response = await _client.PostAsJsonAsync("/api/partners", new PartnerRequest
        {
            Name = "Fortinet資安",
            AppKey = "Fortinet",
            NameOnPartnerMenu = "Fortinet資安專家認證課程",
            NameOnCourseDetailPage = "Fortinet",
            DisplayOrder = 0,
        });
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var created = await response.Content.ReadFromJsonAsync<Partner>();

        Assert.Equal(
            [new Audit("Partner", "Helen", created!.Pkid.ToString(), "Insert", "Fortinet資安")], await AuditRows());
    }

    [Fact]
    public async Task Partner_update_writes_an_Update_row_listing_exactly_the_changed_columns()
    {
        var request = Partner2();
        request.Name = "恆逸Office";
        request.DisplayOrder = 5;

        Assert.Equal(HttpStatusCode.NoContent, (await _client.PutAsJsonAsync("/api/partners", request)).StatusCode);

        Assert.Equal([new Audit("Partner", "Helen", "2", "Update", "Name,DisplayOrder")], await AuditRows());
    }

    [Fact]
    public async Task Partner_update_that_changes_nothing_writes_no_row()
    {
        Assert.Equal(HttpStatusCode.NoContent, (await _client.PutAsJsonAsync("/api/partners", Partner2())).StatusCode);

        Assert.Empty(await AuditRows());
    }

    [Fact]
    public async Task Partner_delete_writes_a_Delete_row_with_the_first_string_column()
    {
        Assert.Equal(HttpStatusCode.NoContent, (await _client.DeleteAsync("/api/partners/3")).StatusCode);

        Assert.Equal([new Audit("Partner", "Helen", "3", "Delete", "100%_轉職")], await AuditRows());
    }

    [Fact]
    public async Task Failed_partner_changes_write_no_row()
    {
        // Partner 1 is referenced by Certification 1: the delete fails on the foreign key and rolls back.
        Assert.Equal(HttpStatusCode.Conflict, (await _client.DeleteAsync("/api/partners/1")).StatusCode);
        // No such partner.
        var missing = Partner2();
        missing.Pkid = 99;
        Assert.Equal(HttpStatusCode.NotFound, (await _client.PutAsJsonAsync("/api/partners", missing)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await _client.DeleteAsync("/api/partners/99")).StatusCode);

        Assert.Empty(await AuditRows());
    }

    // ---- other repositories ----

    [Fact]
    public async Task Course_group_in_use_is_not_deleted_and_writes_no_row()
    {
        await using (var connection = fixture.Connect())
            await connection.ExecuteAsync("""
                INSERT INTO PartnerCourseGroup (Partner_pkid, CourseGroup_pkid, DisplayOrder, Description)
                VALUES (1, 1, 1, N'G')
                """);

        Assert.Equal(HttpStatusCode.Conflict, (await _client.DeleteAsync("/api/course-groups/1")).StatusCode);
        Assert.Empty(await AuditRows());

        Assert.Equal(HttpStatusCode.NoContent, (await _client.DeleteAsync("/api/course-groups/3")).StatusCode);
        Assert.Equal([new Audit("CourseGroup", "Helen", "3", "Delete", "100%_空群組")], await AuditRows());
    }

    [Fact]
    public async Task Password_reset_names_the_password_columns_but_never_writes_the_hash()
    {
        Assert.Equal(
            HttpStatusCode.NoContent, (await _client.PostAsync("/api/app-users/miles@example.com/reset-password", null)).StatusCode);

        var row = Assert.Single(await AuditRows());
        Assert.Equal(new Audit("AppUser", "Helen", row.PrimaryKeyValues, "Update", "PasswordHash,PasswordUpdatedTime"), row);
    }

    [Fact]
    public async Task Profile_rename_writes_an_AppUser_Update_row()
    {
        Assert.Equal(
            HttpStatusCode.OK, (await _client.PutAsJsonAsync("/api/auth/profile", new { userName = "海倫" })).StatusCode);

        Assert.Equal("UserName", Assert.Single(await AuditRows()).ActionDesc);
    }

    [Fact]
    public async Task Role_update_that_only_changes_its_users_writes_no_row()
    {
        // AppUserRole is a table of its own: AppRole's columns are unchanged.
        Assert.Equal(HttpStatusCode.NoContent, (await _client.PutAsJsonAsync("/api/app-roles", new AppRoleRequest
        {
            RoleId = "User",
            RoleName = "User",
            PermissionLevel = 100,
            Description = "一般使用者",
            UserIds = ["helen"],
        })).StatusCode);

        Assert.Empty(await AuditRows());
    }
}
