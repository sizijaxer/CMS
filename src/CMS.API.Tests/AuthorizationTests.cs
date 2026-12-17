using System.Net;
using System.Net.Http.Json;
using CMS.API.Controllers;
using CMS.API.Services;
using Dapper;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc.Controllers;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.DependencyInjection;

namespace CMS.API.Tests;

/// <summary>Every endpoint but POST /api/auth/login needs a valid bearer token.</summary>
public class AuthorizationTests(CmsApiFixture fixture) : IClassFixture<CmsApiFixture>, IAsyncLifetime
{
    public Task InitializeAsync() => fixture.ResetDataAsync();

    public Task DisposeAsync() => Task.CompletedTask;

    private HttpClient Client(string? token)
    {
        var client = fixture.CreateClient();
        client.DefaultRequestHeaders.Authorization = token is null ? null : new("Bearer", token);
        return client;
    }

    public static TheoryData<string> ProtectedGets() =>
    [
        "/api/app-roles", "/api/app-users", "/api/publish-statuses", "/api/partners", "/api/course-groups",
        "/api/courses", "/api/lookups/app-roles", "/api/lookups/promotions?promoCode=x", "/api/auth/me",
        "/api/row-audits?tableName=Course&pkid=1", "/api/menu",
        "/api/menu-groups", "/api/menu-authorizations", "/api/lookups/menu-pages", "/api/auth/report-key",
        "/api/token-usages?dateFrom=2026-12-01&dateTo=2026-12-31",
    ];

    [Fact]
    public void Every_controller_action_but_login_requires_authorization()
    {
        var actions = fixture.Services.GetRequiredService<EndpointDataSource>().Endpoints
            .Select(e => (Endpoint: e, Action: e.Metadata.GetMetadata<ControllerActionDescriptor>()))
            .Where(x => x.Action is not null)
            .ToList();
        Assert.NotEmpty(actions);

        var anonymous = actions
            .Where(x => x.Endpoint.Metadata.GetMetadata<IAllowAnonymous>() is not null)
            .Select(x => $"{x.Action!.ControllerName}.{x.Action.ActionName}");
        Assert.Equal(["Auth.Login"], anonymous);

        Assert.All(actions.Where(x => x.Action!.ActionName != nameof(AuthController.Login)),
            x => Assert.NotEmpty(x.Endpoint.Metadata.GetOrderedMetadata<IAuthorizeData>()));
    }

    [Fact]
    public void Only_change_password_is_open_before_the_default_password_is_changed()
    {
        var open = fixture.Services.GetRequiredService<EndpointDataSource>().Endpoints
            .Where(e => e.Metadata.GetMetadata<AllowBeforePasswordChangeAttribute>() is not null)
            .Select(e => e.Metadata.GetMetadata<ControllerActionDescriptor>())
            .Select(a => $"{a!.ControllerName}.{a.ActionName}");

        Assert.Equal(["Auth.ChangePassword"], open);
    }

    [Fact]
    public void Only_role_user_and_menu_management_and_token_usage_require_the_Admin_role()
    {
        var withRoles = fixture.Services.GetRequiredService<EndpointDataSource>().Endpoints
            .Where(e => e.Metadata.GetOrderedMetadata<IAuthorizeData>().Any(a => !string.IsNullOrEmpty(a.Roles)))
            .Select(e => e.Metadata.GetMetadata<ControllerActionDescriptor>())
            .Select(a => $"{a!.ControllerName}.{a.ActionName}");

        Assert.Equal(
            [
                "AppRoles.Create", "AppRoles.Delete", "AppRoles.Get", "AppRoles.GetAll", "AppRoles.Query", "AppRoles.Update",
                "AppUsers.Create", "AppUsers.Delete", "AppUsers.Get", "AppUsers.GetAll", "AppUsers.Query",
                "AppUsers.ResetPassword", "AppUsers.Update",
                "Lookups.GetAppRoles", "Lookups.GetAppUsers", "Lookups.GetMenuPages",
                "MenuAuthorizations.Get", "MenuAuthorizations.Save",
                "MenuGroups.Create", "MenuGroups.Delete", "MenuGroups.Get", "MenuGroups.GetAll", "MenuGroups.Move",
                "MenuGroups.Update",
                "MenuItems.Create", "MenuItems.Delete", "MenuItems.Get", "MenuItems.Move", "MenuItems.Update",
                "TokenUsages.Get",
            ],
            withRoles.Order(StringComparer.Ordinal));
    }

    /// <summary>
    /// The report key is the one credential that is not a JWT. Each endpoint that accepts it is listed here, and it
    /// accepts nothing else.
    /// </summary>
    [Fact]
    public void Endpoints_that_accept_a_report_key_are_listed()
    {
        var withReportKey = fixture.Services.GetRequiredService<EndpointDataSource>().Endpoints
            .Where(e => e.Metadata.GetOrderedMetadata<IAuthorizeData>()
                .Any(a => a.AuthenticationSchemes?.Split(',').Contains(ReportKeyAuthentication.Scheme) == true))
            .Select(e => e.Metadata.GetMetadata<ControllerActionDescriptor>())
            .Select(a => $"{a!.ControllerName}.{a.ActionName}");

        Assert.Equal(["TokenUsageReports.Report"], withReportKey);
    }

    [Theory]
    [InlineData("GET", "/api/app-roles")]
    [InlineData("POST", "/api/app-roles/query")]
    [InlineData("GET", "/api/app-roles/User")]
    [InlineData("POST", "/api/app-roles")]
    [InlineData("PUT", "/api/app-roles")]
    [InlineData("DELETE", "/api/app-roles/Guest_1")]
    [InlineData("GET", "/api/app-users")]
    [InlineData("POST", "/api/app-users/query")]
    [InlineData("GET", "/api/app-users/helen")]
    [InlineData("POST", "/api/app-users")]
    [InlineData("PUT", "/api/app-users")]
    [InlineData("DELETE", "/api/app-users/miles@example.com")]
    [InlineData("POST", "/api/app-users/helen/reset-password")]
    [InlineData("GET", "/api/lookups/app-roles")]
    [InlineData("GET", "/api/lookups/app-users")]
    [InlineData("GET", "/api/menu-authorizations")]
    [InlineData("PUT", "/api/menu-authorizations")]
    [InlineData("GET", "/api/token-usages?dateFrom=2026-12-01&dateTo=2026-12-31")]
    public async Task Admin_only_endpoint_is_403_for_other_roles_and_saves_nothing(string method, string url)
    {
        var before = await RolesAndUsers();
        // Valid for both the role and the user endpoints, so only the missing role can refuse it.
        var body = new
        {
            roleId = "User", roleName = "Changed", permissionLevel = 1, userIds = new[] { "miles@example.com" },
            userId = "miles@example.com", userName = "Changed", isActive = true, roleIds = new[] { "User" },
        };
        var request = new HttpRequestMessage(new HttpMethod(method), url);
        if (method is "POST" or "PUT")
            request.Content = JsonContent.Create(body);

        var response = await Client(CmsApiFixture.CreateToken(roles: ["User", "Guest_1"])).SendAsync(request);

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
        Assert.Equal(before, await RolesAndUsers());
    }

    private async Task<string> RolesAndUsers()
    {
        await using var connection = fixture.Connect();
        return await connection.QuerySingleAsync<string>("""
            SELECT CONCAT(
                (SELECT * FROM AppRole ORDER BY RoleId FOR JSON PATH),
                (SELECT * FROM AppUser ORDER BY UserId FOR JSON PATH),
                (SELECT UserId, RoleId FROM AppUserRole ORDER BY UserId, RoleId FOR JSON PATH))
            """);
    }

    [Theory]
    [MemberData(nameof(ProtectedGets))]
    public async Task Get_without_token_is_401(string url)
    {
        var response = await Client(null).GetAsync(url);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        Assert.Contains("Bearer", response.Headers.WwwAuthenticate.ToString());
    }

    [Theory]
    [MemberData(nameof(ProtectedGets))]
    public async Task Get_with_valid_token_is_200(string url) =>
        Assert.Equal(HttpStatusCode.OK, (await Client(CmsApiFixture.CreateToken()).GetAsync(url)).StatusCode);

    [Fact]
    public async Task Token_for_a_non_admin_role_is_accepted() =>
        // The business APIs accept every signed-in user; menu assignments do not restrict them.
        Assert.Equal(HttpStatusCode.OK,
            (await Client(CmsApiFixture.CreateToken(roles: "User")).GetAsync("/api/courses")).StatusCode);

    [Fact]
    public async Task Expired_token_is_401() =>
        Assert.Equal(HttpStatusCode.Unauthorized,
            (await Client(CmsApiFixture.CreateToken(expires: DateTime.UtcNow.AddMinutes(-2))).GetAsync("/api/app-roles")).StatusCode);

    [Fact]
    public async Task Token_signed_with_another_key_is_401() =>
        Assert.Equal(HttpStatusCode.Unauthorized,
            (await Client(CmsApiFixture.CreateToken("another-key-0123456789abcdef-xyz")).GetAsync("/api/app-roles")).StatusCode);

    [Fact]
    public async Task Write_without_token_is_401_and_saves_nothing()
    {
        var response = await Client(null).PostAsJsonAsync("/api/app-roles",
            new { roleId = "Hacker", roleName = "Hacker", permissionLevel = 1 });

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        await using var connection = fixture.Connect();
        Assert.Equal(0, await connection.ExecuteScalarAsync<int>("SELECT COUNT(*) FROM AppRole WHERE RoleId = N'Hacker'"));
    }

    [Fact]
    public async Task Login_stays_anonymous()
    {
        var response = await Client(null).PostAsJsonAsync("/api/auth/login", new { userId = "helen", password = "wrong" });

        // 401 from the credential check (ProblemDetails), not from the bearer challenge.
        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        Assert.Empty(response.Headers.WwwAuthenticate);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
    }

    [Fact]
    public async Task Cors_preflight_needs_no_token()
    {
        var request = new HttpRequestMessage(HttpMethod.Options, "/api/app-roles");
        request.Headers.Add("Origin", "http://localhost:4200");
        request.Headers.Add("Access-Control-Request-Method", "GET");
        request.Headers.Add("Access-Control-Request-Headers", "authorization");

        var response = await Client(null).SendAsync(request);

        Assert.True(response.IsSuccessStatusCode, response.StatusCode.ToString());
        Assert.Equal("http://localhost:4200", response.Headers.GetValues("Access-Control-Allow-Origin").Single());
    }

    [Fact]
    public async Task Unauthorized_response_carries_cors_headers()
    {
        // Without them the browser hides the 401 and Angular sees status 0 instead.
        var request = new HttpRequestMessage(HttpMethod.Get, "/api/app-roles");
        request.Headers.Add("Origin", "http://localhost:4200");

        var response = await Client(null).SendAsync(request);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        Assert.Equal("http://localhost:4200", response.Headers.GetValues("Access-Control-Allow-Origin").Single());
    }

    [Fact]
    public async Task Swagger_stays_public() =>
        Assert.Equal(HttpStatusCode.OK, (await Client(null).GetAsync("/swagger/v1/swagger.json")).StatusCode);
}
