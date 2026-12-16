using System.Collections.Concurrent;
using System.Data.Common;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using CMS.API.Data;
using CMS.API.Models;
using CMS.API.Repositories;
using CMS.API.Services;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Data.SqlClient;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace CMS.API.Tests;

/// <summary>Unexpected exceptions become one safe 500; responses that already mean something stay as they are.</summary>
public class ExceptionHandlingTests(CmsApiFixture fixture) : IClassFixture<CmsApiFixture>, IAsyncLifetime
{
    private const string Secret = "SELECT PasswordHash FROM AppUser; Server=db01;Password=hunter2";
    private readonly LogCollector _logs = new();

    public Task InitializeAsync() => fixture.ResetDataAsync();

    public Task DisposeAsync() => Task.CompletedTask;

    // ---- fakes ----

    private sealed class ThrowingPartnerRepository : IPartnerRepository
    {
        private static InvalidOperationException Error() => new(Secret);
        public Task<IEnumerable<Partner>> QueryAsync(PartnerQuery query) => throw Error();
        public Task<Partner?> GetAsync(int pkid) => throw Error();
        public Task<short> CreateAsync(PartnerRequest request) => throw Error();
        public Task<bool> UpdateAsync(PartnerRequest request) => throw Error();
        public Task<bool> DeleteAsync(int pkid) => throw Error();
    }

    /// <summary>Every query fails with a real SqlException naming a missing table.</summary>
    private sealed class BrokenRowAuditRepository(IDbConnectionFactory db) : IRowAuditRepository
    {
        public async Task<IEnumerable<RowAuditRecord>> GetHistoryAsync(string tableName, int pkid)
        {
            await using var connection = await db.OpenAsync();
            return await Dapper.SqlMapper.QueryAsync<RowAuditRecord>(connection, "SELECT * FROM NoSuchSecretTable");
        }
    }

    private sealed class UnreachableDatabase : IDbConnectionFactory
    {
        public Task<DbConnection> OpenAsync() => throw new InvalidOperationException(Secret);
    }

    private sealed class LogCollector : ILoggerProvider, ILogger
    {
        public ConcurrentQueue<(LogLevel Level, Exception? Exception)> Entries { get; } = new();
        public ILogger CreateLogger(string categoryName) => this;
        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;
        public bool IsEnabled(LogLevel logLevel) => true;
        public void Log<TState>(LogLevel level, EventId id, TState state, Exception? exception,
            Func<TState, Exception?, string> formatter) => Entries.Enqueue((level, exception));
        public void Dispose() { }
    }

    private HttpClient Client(Action<IServiceCollection> services)
    {
        var client = fixture.WithWebHostBuilder(builder => builder.ConfigureTestServices(s =>
        {
            s.AddSingleton<ILoggerProvider>(_logs);
            services(s);
        })).CreateClient();
        client.DefaultRequestHeaders.Authorization = new("Bearer", CmsApiFixture.CreateToken());
        return client;
    }

    private HttpClient ThrowingClient() => Client(s => s.AddScoped<IPartnerRepository, ThrowingPartnerRepository>());

    private static async Task AssertSafe500(HttpResponseMessage response)
    {
        Assert.Equal(HttpStatusCode.InternalServerError, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        // Exactly these members: nothing of the exception can be in an extra one.
        Assert.Equal(["type", "title", "status", "detail"], body.EnumerateObject().Select(p => p.Name));
        Assert.Equal(500, body.GetProperty("status").GetInt32());
        Assert.Equal("An error occurred while processing your request.", body.GetProperty("title").GetString());
        Assert.Equal(UnhandledExceptionHandler.Message, body.GetProperty("detail").GetString());
    }

    // ---- unexpected errors ----

    [Theory]
    [InlineData("GET", "/api/partners")]
    [InlineData("GET", "/api/partners/1")]
    [InlineData("DELETE", "/api/partners/1")]
    public async Task Unhandled_exception_is_a_generic_500(string method, string url) =>
        await AssertSafe500(await ThrowingClient().SendAsync(new HttpRequestMessage(new HttpMethod(method), url)));

    [Fact]
    public async Task Response_is_the_same_whatever_the_client_accepts()
    {
        var request = new HttpRequestMessage(HttpMethod.Get, "/api/partners");
        request.Headers.Accept.ParseAdd("text/html");

        await AssertSafe500(await ThrowingClient().SendAsync(request));
    }

    [Fact]
    public async Task Sql_error_is_a_generic_500_and_is_logged_in_full()
    {
        var client = Client(s => s.AddScoped<IRowAuditRepository, BrokenRowAuditRepository>());

        await AssertSafe500(await client.GetAsync("/api/row-audits?tableName=Course&pkid=1"));

        var logged = Assert.Single(_logs.Entries, e => e.Level == LogLevel.Error).Exception;
        Assert.Contains("NoSuchSecretTable", Assert.IsType<SqlException>(logged).Message);
        Assert.Contains(nameof(BrokenRowAuditRepository), logged.StackTrace);
    }

    [Fact]
    public async Task Unreachable_database_is_a_500_not_a_401()
    {
        // The signing key is in the database too. A 401 here would sign every user out.
        var client = Client(s => s.AddSingleton<IDbConnectionFactory, UnreachableDatabase>());

        await AssertSafe500(await client.GetAsync("/api/partners"));
    }

    [Fact]
    public async Task Error_response_carries_cors_headers()
    {
        // Without them the browser hides the 500 and Angular sees status 0 instead.
        var request = new HttpRequestMessage(HttpMethod.Get, "/api/partners");
        request.Headers.Add("Origin", "http://localhost:4200");

        var response = await ThrowingClient().SendAsync(request);

        await AssertSafe500(response);
        Assert.Equal("http://localhost:4200", response.Headers.GetValues("Access-Control-Allow-Origin").Single());
    }

    // ---- unchanged responses, on the same host ----

    [Fact]
    public async Task Missing_token_is_still_a_bare_401()
    {
        var client = ThrowingClient();
        client.DefaultRequestHeaders.Authorization = null;

        var response = await client.GetAsync("/api/partners");

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        Assert.Contains("Bearer", response.Headers.WwwAuthenticate.ToString());
        Assert.Empty(await response.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task Missing_role_is_still_a_bare_403()
    {
        var client = ThrowingClient();
        client.DefaultRequestHeaders.Authorization = new("Bearer", CmsApiFixture.CreateToken(roles: "User"));

        var response = await client.PostAsync("/api/app-users/helen/reset-password", null);

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
        Assert.Empty(await response.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task Validation_error_is_still_a_400_keyed_by_field()
    {
        var response = await ThrowingClient().PostAsJsonAsync("/api/partners", new { });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("廠商名稱為必填", body.GetProperty("errors").GetProperty("Name")[0].GetString());
    }
}
