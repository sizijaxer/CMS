using System.Text;
using System.Text.RegularExpressions;
using CMS.API.Services;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Tokens;
using Dapper;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Data.SqlClient;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace CMS.API.Tests;

/// <summary>
/// Hosts the API against a throwaway database built from database/admin.sql, course.sql,
/// promotion.sql, menu.sql and token-usage.sql, so the tests run the real SQL without touching the CMS database. Set CMS_TEST_SERVER to use another SQL Server.
/// </summary>
public class CmsApiFixture : WebApplicationFactory<Program>, IAsyncLifetime
{
    private readonly string _databaseName = $"CMS_Test_{Guid.NewGuid():N}";
    private readonly string _server = Environment.GetEnvironmentVariable("CMS_TEST_SERVER") ?? @".\SQLEXPRESS";

    private string ConnectionString(string database) =>
        $"Server={_server};Database={database};Trusted_Connection=True;TrustServerCertificate=True;Encrypt=False";

    public SqlConnection Connect() => new(ConnectionString(_databaseName));

    protected override void ConfigureWebHost(IWebHostBuilder builder) =>
        builder.UseSetting("ConnectionStrings:CMS", ConnectionString(_databaseName));

    /// <summary>appConfig.symmetricSecurityKey as seeded by <see cref="ResetDataAsync"/>.</summary>
    public const string SigningKey = "test-signing-key-0123456789abcdef";

    /// <summary>Every API endpoint but login needs a bearer token: clients start with one for helen (Admin).</summary>
    protected override void ConfigureClient(HttpClient client)
    {
        base.ConfigureClient(client);
        client.DefaultRequestHeaders.Authorization = new("Bearer", CreateToken());
    }

    /// <summary>
    /// A token like POST /api/auth/login issues, signed with <paramref name="key"/>. <paramref name="passwordTime"/>
    /// must be the user's PasswordUpdatedTime (NULL for the seeded users), or the API answers 401.
    /// </summary>
    public static string CreateToken(
        string key = SigningKey, DateTime? expires = null, string userId = "helen",
        DateTime? passwordTime = null, params string[] roles)
    {
        var expiry = expires ?? DateTime.UtcNow.AddHours(24);
        var claims = new Dictionary<string, object>
        {
            ["sub"] = userId, ["name"] = "Helen", [PasswordGate.StampClaim] = PasswordGate.Stamp(passwordTime),
        };
        claims["role"] = roles.Length > 0 ? roles : ["Admin"];
        return new JsonWebTokenHandler().CreateToken(new SecurityTokenDescriptor
        {
            Claims = claims,
            IssuedAt = expiry.AddHours(-24),
            NotBefore = expiry.AddHours(-24),
            Expires = expiry,
            SigningCredentials = new SigningCredentials(
                new SymmetricSecurityKey(Encoding.UTF8.GetBytes(key)), SecurityAlgorithms.HmacSha256),
        });
    }

    public async Task InitializeAsync()
    {
        // Fail before any request if the override ever stops applying: the tests delete all rows.
        Assert.Equal(
            ConnectionString(_databaseName),
            Services.GetRequiredService<IConfiguration>().GetConnectionString("CMS"));

        await using (var master = new SqlConnection(ConnectionString("master")))
            await master.ExecuteAsync($"CREATE DATABASE [{_databaseName}]");

        await using var connection = Connect();
        await connection.OpenAsync();
        foreach (var file in new[] { "admin.sql", "course.sql", "promotion.sql", "menu.sql", "token-usage.sql" })
            await RunScriptAsync(connection, file);
    }

    /// <summary>Runs database/menu.sql (again), as an operator would: after a reset it adds the starting menu.</summary>
    public async Task RunMenuScriptAsync()
    {
        await using var connection = Connect();
        await connection.OpenAsync();
        await RunScriptAsync(connection, "menu.sql", skipExisting: false);
    }

    /// <summary>Runs database/token-usage.sql (again), as an operator would: after a reset it adds the starting prices.</summary>
    public async Task RunTokenUsageScriptAsync()
    {
        await using var connection = Connect();
        await connection.OpenAsync();
        await RunScriptAsync(connection, "token-usage.sql", skipExisting: false);
    }

    private static async Task RunScriptAsync(SqlConnection connection, string file, bool skipExisting = true)
    {
        var script = await File.ReadAllTextAsync(Path.Combine(AppContext.BaseDirectory, file));
        foreach (var batch in Regex.Split(script, @"^\s*GO\s*$", RegexOptions.Multiline | RegexOptions.IgnoreCase))
        {
            // The script starts with USE [CMS]; stay in the test database.
            var sql = Regex.Replace(batch, @"^\s*USE\s+\S+\s*$", "", RegexOptions.Multiline | RegexOptions.IgnoreCase);
            if (string.IsNullOrWhiteSpace(sql))
                continue;

            // Each script is a standalone export, so tables such as PublishStatus, and their
            // constraints, appear in more than one.
            var created = Regex.Match(
                sql, @"(?:CREATE\s+TABLE\s+\[dbo\]\.|ADD\s+CONSTRAINT\s+)\[(\w+)\]", RegexOptions.IgnoreCase);
            if (skipExisting && created.Success && await connection.ExecuteScalarAsync<int?>(
                    "SELECT OBJECT_ID(@name)", new { name = created.Groups[1].Value }) is not null)
                continue;

            await connection.ExecuteAsync(sql);
        }
    }

    /// <summary>
    /// Restores the rows every test starts from. The menu and the prices are empty: see <see cref="RunMenuScriptAsync"/>
    /// and <see cref="RunTokenUsageScriptAsync"/>.
    /// </summary>
    public async Task ResetDataAsync()
    {
        await using var connection = Connect();
        await connection.ExecuteAsync("""
            DELETE FROM RowAudit;
            DELETE FROM TokenUsageMessage;
            DELETE FROM ModelPrice;
            DELETE FROM AppUserReportKey;
            DELETE FROM AppRoleMenuItem;
            DELETE FROM MenuItem;
            DELETE FROM MenuGroup;
            DELETE FROM FeaturedPromoItem;
            DELETE FROM Promotion2;
            DELETE FROM TrainingCenter;
            DELETE FROM CourseFAQ;
            DELETE FROM CourseRelatedLink;
            DELETE FROM LinkDefinition;
            DELETE FROM HotCourse;
            DELETE FROM CourseRecomm;
            DELETE FROM Course;
            DELETE FROM Certification;
            DELETE FROM JobCategory;
            DELETE FROM PartnerCourseGroup;
            DELETE FROM CourseGroup;
            DELETE FROM Partner;
            DELETE FROM AppUserRole;
            DELETE FROM AppUser;
            DELETE FROM AppRole;
            DELETE FROM PublishStatus;
            DELETE FROM SysConfig;
            INSERT INTO SysConfig (configKey, configValue) VALUES (N'appConfig', N'{"defaultPassword":"Test@1234","symmetricSecurityKey":"test-signing-key-0123456789abcdef"}');
            INSERT INTO AppRole (RoleId, RoleName, PermissionLevel, Description) VALUES
                (N'User', N'User', 100, N'一般使用者'),
                (N'Admin', N'Administrator', 1, N'系統管理員'),
                (N'Guest_1', N'100% Guest', 100, NULL);
            INSERT INTO AppUser (UserId, UserName, IsActive, PasswordHash) VALUES
                (N'helen', N'Helen', 1, N'secret-hash'),
                (N'miles@example.com', N'Miles', 0, N'secret-hash');
            INSERT INTO AppUserRole (UserId, RoleId) VALUES (N'helen', N'Admin');
            INSERT INTO PublishStatus (pkid, Description, IsDraft, IsPublished, IsDiscontinued) VALUES
                (3, N'已下架', 0, 0, 1),
                (1, N'草稿', 1, 0, 0),
                (2, N'上架中_100%', 0, 1, 0);
            SET IDENTITY_INSERT Partner ON;
            INSERT INTO Partner (pkid, Name, AppKey, NameOnPartnerMenu, NameOnCourseDetailPage, DisplayOrder, ImageFilename) VALUES
                (1, N'CompTIA', 'CompTIA', N'CompTIA 認證', N'CompTIA', 3, 'CompTIA.png'),
                (2, N'恆逸Office商業應用', 'Office', N'恆逸Office商業應用', N'Office商業應用', 1, NULL),
                (3, N'100%_轉職', '轉職培訓', N'轉職培訓系列', N'轉職', 1, 'career.svg');
            SET IDENTITY_INSERT Partner OFF;
            DBCC CHECKIDENT ('Partner', RESEED, 3) WITH NO_INFOMSGS;
            SET IDENTITY_INSERT CourseGroup ON;
            INSERT INTO CourseGroup (pkid, Description) VALUES
                (1, N'轉職培訓'),
                (2, N'Oracle SQL/DB系列'),
                (3, N'100%_空群組');
            SET IDENTITY_INSERT CourseGroup OFF;
            DBCC CHECKIDENT ('CourseGroup', RESEED, 3) WITH NO_INFOMSGS;
            SET IDENTITY_INSERT Certification ON;
            INSERT INTO Certification (pkid, Partner_pkid, Title) VALUES (1, 1, N'Security+'), (2, 2, N'MOS Expert'), (3, 1, N'A+');
            SET IDENTITY_INSERT Certification OFF;
            DBCC CHECKIDENT ('Certification', RESEED, 3) WITH NO_INFOMSGS;
            SET IDENTITY_INSERT JobCategory ON;
            INSERT INTO JobCategory (pkid, Description) VALUES (1, N'雲端技術'), (2, N'資訊安全');
            SET IDENTITY_INSERT JobCategory OFF;
            DBCC CHECKIDENT ('JobCategory', RESEED, 2) WITH NO_INFOMSGS;
            """);
    }

    async Task IAsyncLifetime.DisposeAsync()
    {
        await base.DisposeAsync();
        SqlConnection.ClearAllPools();
        await using var master = new SqlConnection(ConnectionString("master"));
        await master.ExecuteAsync($"""
            IF DB_ID('{_databaseName}') IS NOT NULL
            BEGIN
                ALTER DATABASE [{_databaseName}] SET SINGLE_USER WITH ROLLBACK IMMEDIATE;
                DROP DATABASE [{_databaseName}];
            END
            """);
    }
}
