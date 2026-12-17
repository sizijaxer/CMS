using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using CMS.API.Services;
using Dapper;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Tokens;

namespace CMS.API.Tests;

public class AuthApiTests(CmsApiFixture fixture) : IClassFixture<CmsApiFixture>, IAsyncLifetime
{
    // Anonymous: login must work without a token, and each /me test sends its own.
    private readonly HttpClient _client = AnonymousClient(fixture);

    private static HttpClient AnonymousClient(CmsApiFixture fixture)
    {
        var client = fixture.CreateClient();
        client.DefaultRequestHeaders.Authorization = null;
        return client;
    }

    private const string Password = "P@ssw0rd!";
    private const string SigningKey = CmsApiFixture.SigningKey;

    public async Task InitializeAsync()
    {
        await fixture.ResetDataAsync();
        // helen (active, Admin) and miles (inactive) get a real password; helen also gets a second role.
        await using var connection = fixture.Connect();
        await connection.ExecuteAsync("""
            UPDATE AppUser SET PasswordHash = @hash;
            INSERT INTO AppUserRole (UserId, RoleId) VALUES (N'helen', N'User');
            """, new { hash = DefaultPasswordProvider.Hash(Password) });
    }

    public Task DisposeAsync() => Task.CompletedTask;

    private Task<HttpResponseMessage> Login(string userId, string password) =>
        _client.PostAsJsonAsync("/api/auth/login", new { userId, password });

    private static async Task AssertInvalidCredentials(HttpResponseMessage response)
    {
        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        var body = await response.Content.ReadAsStringAsync();
        Assert.Contains("invalid credentials", body);
        Assert.DoesNotContain("accessToken", body);
    }

    [Fact]
    public async Task Valid_active_user_gets_profile_and_token()
    {
        var response = await Login("helen", Password);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal(["userId", "userName", "accessToken", "mustChangePassword"], body.EnumerateObject().Select(p => p.Name));
        Assert.Equal("helen", body.GetProperty("userId").GetString());
        Assert.Equal("Helen", body.GetProperty("userName").GetString());
        Assert.False(string.IsNullOrEmpty(body.GetProperty("accessToken").GetString()));
        Assert.False(body.GetProperty("mustChangePassword").GetBoolean());
    }

    [Fact]
    public async Task Route_is_case_insensitive()
    {
        var response = await _client.PostAsJsonAsync("/api/Auth/login", new { userId = "helen", password = Password });
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    [Fact]
    public async Task Token_is_signed_with_SysConfig_key_and_carries_user_and_role_claims()
    {
        var before = DateTime.UtcNow;
        var body = await (await Login("helen", Password)).Content.ReadFromJsonAsync<JsonElement>();
        var token = body.GetProperty("accessToken").GetString()!;

        var result = await new JsonWebTokenHandler().ValidateTokenAsync(token, new TokenValidationParameters
        {
            ValidateIssuer = false,
            ValidateAudience = false,
            IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(SigningKey)),
        });
        Assert.True(result.IsValid, result.Exception?.Message);

        var jwt = (JsonWebToken)result.SecurityToken;
        Assert.Equal("HS256", jwt.Alg);
        Assert.Equal("helen", jwt.Subject);
        Assert.Equal("Helen", jwt.GetClaim("name").Value);
        Assert.Equal(["Admin", "User"], jwt.Claims.Where(c => c.Type == "role").Select(c => c.Value).Order());

        // ~24 hours (the JWT times are whole seconds).
        Assert.Equal(TimeSpan.FromHours(24), jwt.ValidTo - jwt.IssuedAt);
        Assert.InRange(jwt.IssuedAt, before.AddSeconds(-5), DateTime.UtcNow.AddSeconds(5));
    }

    [Fact]
    public async Task Token_is_rejected_with_another_key()
    {
        var body = await (await Login("helen", Password)).Content.ReadFromJsonAsync<JsonElement>();

        var result = await new JsonWebTokenHandler().ValidateTokenAsync(body.GetProperty("accessToken").GetString(),
            new TokenValidationParameters
            {
                ValidateIssuer = false,
                ValidateAudience = false,
                IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes("another-key-0123456789abcdef-xyz")),
            });
        Assert.False(result.IsValid);
    }

    [Fact]
    public async Task User_without_roles_gets_no_role_claim()
    {
        await using (var connection = fixture.Connect())
            await connection.ExecuteAsync("DELETE FROM AppUserRole");

        var body = await (await Login("helen", Password)).Content.ReadFromJsonAsync<JsonElement>();
        var jwt = new JsonWebToken(body.GetProperty("accessToken").GetString());
        Assert.DoesNotContain(jwt.Claims, c => c.Type == "role");
    }

    [Fact]
    public async Task Wrong_password_is_401() => await AssertInvalidCredentials(await Login("helen", "wrong"));

    [Fact]
    public async Task Unknown_user_is_401() => await AssertInvalidCredentials(await Login("nobody", Password));

    [Fact]
    public async Task Inactive_user_is_401() =>
        await AssertInvalidCredentials(await Login("miles@example.com", Password));

    [Theory]
    [InlineData("HELEN")]  // the column collation is case-insensitive; the check is not
    [InlineData("helen ")] // SQL '=' ignores trailing spaces
    public async Task UserId_must_match_exactly(string userId) =>
        await AssertInvalidCredentials(await Login(userId, Password));

    [Fact]
    public async Task All_failures_get_the_same_answer()
    {
        var bodies = new List<string>();
        foreach (var (userId, password) in new[] { ("helen", "wrong"), ("nobody", Password), ("miles@example.com", Password) })
        {
            var json = await (await Login(userId, password)).Content.ReadFromJsonAsync<JsonElement>();
            bodies.Add($"{json.GetProperty("title").GetString()}|{json.GetProperty("detail").GetString()}");
        }
        Assert.Single(bodies.Distinct());
    }

    [Fact]
    public async Task Missing_fields_are_400()
    {
        var response = await _client.PostAsJsonAsync("/api/auth/login", new { userId = "helen" });
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task PasswordHash_never_appears_in_the_response()
    {
        var hash = DefaultPasswordProvider.Hash(Password);
        foreach (var (userId, password) in new[] { ("helen", Password), ("helen", "wrong"), ("miles@example.com", Password) })
        {
            var text = await (await Login(userId, password)).Content.ReadAsStringAsync();
            Assert.DoesNotContain("passwordHash", text, StringComparison.OrdinalIgnoreCase);
            Assert.DoesNotContain(hash, text, StringComparison.OrdinalIgnoreCase);

            // Nor inside the token's payload.
            var json = JsonSerializer.Deserialize<JsonElement>(text);
            if (json.TryGetProperty("accessToken", out var token))
            {
                var payload = Encoding.UTF8.GetString(Base64UrlEncoder.DecodeBytes(token.GetString()!.Split('.')[1]));
                Assert.DoesNotContain(hash, payload);
                Assert.DoesNotContain("password", payload, StringComparison.OrdinalIgnoreCase);
            }
        }
    }

    // ---- bearer token validation (GET /api/auth/me) ----

    private async Task<string> LoginToken() =>
        (await (await Login("helen", Password)).Content.ReadFromJsonAsync<JsonElement>())
            .GetProperty("accessToken").GetString()!;

    private Task<HttpResponseMessage> Me(string? token)
    {
        var request = new HttpRequestMessage(HttpMethod.Get, "/api/auth/me");
        if (token is not null)
            request.Headers.Authorization = new("Bearer", token);
        return _client.SendAsync(request);
    }

    private static string MakeToken(string key = SigningKey, DateTime? expires = null, bool withExpiry = true)
    {
        var now = DateTime.UtcNow;
        var descriptor = new SecurityTokenDescriptor
        {
            Claims = new Dictionary<string, object>
            {
                ["sub"] = "helen", ["name"] = "Helen", ["role"] = new[] { "Admin" }, ["pwd_time"] = "0",
            },
            SigningCredentials = new SigningCredentials(
                new SymmetricSecurityKey(Encoding.UTF8.GetBytes(key)), SecurityAlgorithms.HmacSha256),
        };
        if (withExpiry)
        {
            descriptor.Expires = expires ?? now.AddHours(1);
            descriptor.NotBefore = descriptor.IssuedAt = descriptor.Expires.Value.AddHours(-24);
        }
        return new JsonWebTokenHandler { SetDefaultTimesOnTokenCreation = withExpiry }.CreateToken(descriptor);
    }

    [Fact]
    public async Task Me_returns_the_caller_from_a_login_token()
    {
        var response = await Me(await LoginToken());

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("helen", body.GetProperty("userId").GetString());
        Assert.Equal("Helen", body.GetProperty("userName").GetString());
        Assert.Equal(["Admin", "User"], body.GetProperty("roleIds").EnumerateArray().Select(r => r.GetString()).Order());
    }

    [Fact]
    public async Task Me_without_token_is_401()
    {
        var response = await Me(null);
        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        Assert.Contains("Bearer", response.Headers.WwwAuthenticate.ToString());
    }

    [Fact]
    public async Task Token_signed_with_another_key_is_401() =>
        Assert.Equal(HttpStatusCode.Unauthorized, (await Me(MakeToken("another-key-0123456789abcdef-xyz"))).StatusCode);

    [Fact]
    public async Task Expired_token_is_401() =>
        Assert.Equal(HttpStatusCode.Unauthorized, (await Me(MakeToken(expires: DateTime.UtcNow.AddMinutes(-2)))).StatusCode);

    [Fact]
    public async Task Token_without_expiry_is_401() =>
        Assert.Equal(HttpStatusCode.Unauthorized, (await Me(MakeToken(withExpiry: false))).StatusCode);

    [Fact]
    public async Task Token_with_test_key_and_valid_times_is_accepted() =>
        Assert.Equal(HttpStatusCode.OK, (await Me(MakeToken())).StatusCode); // guards the 401 tests above

    [Fact]
    public async Task Tampered_token_is_401()
    {
        var parts = (await LoginToken()).Split('.');
        var payload = Encoding.UTF8.GetString(Base64UrlEncoder.DecodeBytes(parts[1])).Replace("\"Helen\"", "\"Mallory\"");
        var tampered = $"{parts[0]}.{Base64UrlEncoder.Encode(payload)}.{parts[2]}";

        Assert.Equal(HttpStatusCode.Unauthorized, (await Me(tampered)).StatusCode);
    }

    [Fact]
    public async Task Unsigned_token_is_401()
    {
        var parts = (await LoginToken()).Split('.');
        var header = Base64UrlEncoder.Encode("""{"alg":"none","typ":"JWT"}""");

        Assert.Equal(HttpStatusCode.Unauthorized, (await Me($"{header}.{parts[1]}.")).StatusCode);
    }

    [Theory]
    [InlineData("not-a-jwt")]
    [InlineData("")]
    public async Task Malformed_token_is_401(string token) =>
        Assert.Equal(HttpStatusCode.Unauthorized, (await Me(token)).StatusCode);

    [Theory]
    [InlineData("""{"defaultPassword":"Test@1234"}""")]                    // no key
    [InlineData("""{"symmetricSecurityKey":"too-short"}""")]               // under 256 bits
    [InlineData(null)]                                                       // no appConfig row
    public async Task Missing_or_short_signing_key_is_500(string? config)
    {
        await using (var connection = fixture.Connect())
        {
            await connection.ExecuteAsync("DELETE FROM SysConfig");
            if (config is not null)
                await connection.ExecuteAsync(
                    "INSERT INTO SysConfig (configKey, configValue) VALUES (N'appConfig', @config)", new { config });
        }

        var response = await Login("helen", Password);

        Assert.Equal(HttpStatusCode.InternalServerError, response.StatusCode);
        Assert.DoesNotContain("accessToken", await response.Content.ReadAsStringAsync());
    }
}
