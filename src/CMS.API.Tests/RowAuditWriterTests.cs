using System.Security.Claims;
using CMS.API.Data;
using CMS.API.Models;
using CMS.API.Services;
using Dapper;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.DependencyInjection;

namespace CMS.API.Tests;

public class RowAuditWriterTests(CmsApiFixture fixture) : IClassFixture<CmsApiFixture>, IAsyncLifetime
{
    /// <summary>09:30:15 local time in the fake UTC+8 zone.</summary>
    private static readonly DateTimeOffset Now = new(2026, 12, 16, 1, 30, 15, TimeSpan.Zero);

    public async Task InitializeAsync()
    {
        await fixture.ResetDataAsync();
        await using var connection = fixture.Connect();
        await connection.ExecuteAsync("DELETE FROM RowAudit");
    }

    public Task DisposeAsync() => Task.CompletedTask;

    private sealed class FixedTime : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => Now;
        public override TimeZoneInfo LocalTimeZone => TimeZoneInfo.CreateCustomTimeZone("UTC+8", TimeSpan.FromHours(8), "UTC+8", "UTC+8");
    }

    /// <summary>A writer whose request is signed in with <paramref name="claims"/>; none means no signed-in user.</summary>
    private RowAuditWriter Writer(params Claim[] claims)
    {
        var identity = claims.Length > 0 ? new ClaimsIdentity(claims, "Bearer", "name", "role") : new ClaimsIdentity();
        var accessor = new HttpContextAccessor { HttpContext = new DefaultHttpContext { User = new(identity) } };
        return new RowAuditWriter(fixture.Services.GetRequiredService<IDbConnectionFactory>(), accessor, new FixedTime());
    }

    private RowAuditWriter SignedInWriter() => Writer(new Claim("sub", "helen"), new Claim("name", "Helen"));

    private static AppRole Role() => new()
    {
        Pkid = 7, RoleId = "Editor", RoleName = "編輯", PermissionLevel = 50, Description = "內容編輯",
    };

    private class Unkeyed
    {
        public string Name { get; set; } = "x";
    }

    private class NoStrings
    {
        public int Pkid { get; set; } = 3;
        public int Count { get; set; }
    }

    // ---- ActionDesc ----

    [Fact]
    public void Insert_uses_the_first_string_property_as_ActionDesc()
    {
        var entry = SignedInWriter().BuildInsert("AppRole", Role());

        Assert.Equal("AppRole", entry.TableName);
        Assert.Equal("Insert", entry.ActionType);
        Assert.Equal("Editor", entry.ActionDesc);
    }

    [Fact]
    public void Delete_uses_the_first_string_property_as_ActionDesc()
    {
        var entry = SignedInWriter().BuildDelete("AppRole", Role());

        Assert.Equal("Delete", entry.ActionType);
        Assert.Equal("Editor", entry.ActionDesc);
    }

    [Fact]
    public void First_string_property_comes_from_the_base_class_first()
    {
        // Course declares OfficialTitle first, but CourseId on its base CourseListItem comes earlier.
        var course = new Course { Pkid = 12, CourseId = "SEC101", Title = "資安入門", OfficialTitle = "Official" };

        Assert.Equal("SEC101", SignedInWriter().BuildInsert("Course", course).ActionDesc);
    }

    [Fact]
    public void Null_first_string_property_gives_null_ActionDesc_and_no_string_property_gives_null()
    {
        var role = Role();
        role.RoleId = null!;

        Assert.Null(SignedInWriter().BuildDelete("AppRole", role).ActionDesc);
        Assert.Null(SignedInWriter().BuildInsert("Thing", new NoStrings()).ActionDesc);
    }

    [Fact]
    public void Update_lists_exactly_the_changed_property_names_in_declaration_order()
    {
        var before = Role();
        var after = Role();
        after.Description = null;
        after.RoleName = "主編";
        after.PermissionLevel = 40;
        after.Users = [new AppUserLookup()]; // lists are not columns: ignored

        var entry = SignedInWriter().BuildUpdate("AppRole", before, after);

        Assert.Equal("Update", entry.ActionType);
        Assert.Equal("RoleName,PermissionLevel,Description", entry.ActionDesc);
    }

    [Fact]
    public void Update_with_nothing_changed_gives_an_empty_ActionDesc()
    {
        Assert.Equal("",SignedInWriter().BuildUpdate("AppRole", Role(), Role()).ActionDesc);
    }

    [Fact]
    public void ActionDesc_is_truncated_at_1000_characters()
    {
        var role = Role();
        role.RoleId = new string('角', 1500);

        var desc = SignedInWriter().BuildInsert("AppRole", role).ActionDesc;

        Assert.Equal(new string('角', RowAuditWriter.MaxActionDescLength), desc);
    }

    // ---- PrimaryKeyValues, UserName, DateTime ----

    [Fact]
    public void PrimaryKeyValues_is_the_pkid_as_a_string()
    {
        Assert.Equal("7", SignedInWriter().BuildInsert("AppRole", Role()).PrimaryKeyValues);
    }

    [Fact]
    public void Entity_without_pkid_is_refused()
    {
        Assert.Throws<InvalidOperationException>(() => SignedInWriter().BuildInsert("Unkeyed", new Unkeyed()));
    }

    [Fact]
    public void UserName_is_the_tokens_name_claim()
    {
        Assert.Equal("Helen", SignedInWriter().BuildInsert("AppRole", Role()).UserName);
    }

    [Fact]
    public void UserName_falls_back_to_system_without_a_signed_in_user()
    {
        Assert.Equal("system", Writer().BuildInsert("AppRole", Role()).UserName);

        var noContext = new RowAuditWriter(
            fixture.Services.GetRequiredService<IDbConnectionFactory>(), new HttpContextAccessor(), new FixedTime());
        Assert.Equal("system", noContext.BuildInsert("AppRole", Role()).UserName);
    }

    [Fact]
    public void DateTime_is_the_current_local_time()
    {
        Assert.Equal(new DateTime(2026, 12, 16, 9, 30, 15), SignedInWriter().BuildInsert("AppRole", Role()).DateTime);
    }

    // ---- writing ----

    private async Task<List<RowAuditEntry>> ReadRows()
    {
        await using var connection = fixture.Connect();
        return (await connection.QueryAsync<RowAuditEntry>("""
            SELECT TableName, UserName, PrimaryKeyValues, ActionType, ActionDesc, [DateTime]
            FROM RowAudit ORDER BY pkid
            """)).ToList();
    }

    [Fact]
    public async Task Log_methods_insert_one_row_each()
    {
        var writer = SignedInWriter();
        var after = Role();
        after.RoleName = "主編";

        await writer.LogInsertAsync("AppRole", Role());
        Assert.True(await writer.LogUpdateAsync("AppRole", Role(), after));
        await writer.LogDeleteAsync("AppRole", after);

        var stamp = new DateTime(2026, 12, 16, 9, 30, 15);
        Assert.Equal(
            [
                new RowAuditEntry("AppRole", "Helen", "7", "Insert", "Editor", stamp),
                new RowAuditEntry("AppRole", "Helen", "7", "Update", "RoleName", stamp),
                new RowAuditEntry("AppRole", "Helen", "7", "Delete", "Editor", stamp),
            ],
            await ReadRows());
    }

    [Fact]
    public async Task Update_with_nothing_changed_writes_no_row()
    {
        Assert.False(await SignedInWriter().LogUpdateAsync("AppRole", Role(), Role()));
        Assert.Empty(await ReadRows());
    }

    [Fact]
    public async Task Long_Chinese_ActionDesc_fits_the_varchar_column()
    {
        // 1000 Chinese characters are 2000 bytes in the CP950 varchar(1000) column.
        var role = Role();
        role.RoleId = new string('角', 1500);

        await SignedInWriter().LogInsertAsync("AppRole", role);

        Assert.Equal(new string('角', 500), Assert.Single(await ReadRows()).ActionDesc);
    }

    [Fact]
    public async Task Row_is_written_in_the_callers_transaction()
    {
        await using var connection = fixture.Connect();
        await connection.OpenAsync();
        await using (var transaction = await connection.BeginTransactionAsync())
        {
            await SignedInWriter().LogDeleteAsync("AppRole", Role(), connection, transaction);
            await transaction.RollbackAsync();
        }

        Assert.Empty(await ReadRows());
    }
}
