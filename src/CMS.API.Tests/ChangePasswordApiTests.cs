using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using CMS.API.Services;
using Dapper;

namespace CMS.API.Tests;

/// <summary>POST /api/auth/change-password for the token's user (helen, through the fixture's client).</summary>
public class ChangePasswordApiTests(CmsApiFixture fixture) : IClassFixture<CmsApiFixture>, IAsyncLifetime
{
    private const string Current = "Old-pass1";
    private const string NewPassword = "New-pass2";
    private static readonly DateTime LongAgo = new(2020, 1, 1);

    private readonly HttpClient _client = Client(fixture, "helen");

    private static HttpClient Client(CmsApiFixture fixture, string userId)
    {
        var client = fixture.CreateClient();
        client.DefaultRequestHeaders.Authorization =
            new("Bearer", CmsApiFixture.CreateToken(userId: userId, passwordTime: LongAgo));
        return client;
    }

    public async Task InitializeAsync()
    {
        await fixture.ResetDataAsync();
        await using var connection = fixture.Connect();
        await connection.ExecuteAsync(
            "UPDATE AppUser SET PasswordHash = @hash, PasswordUpdatedTime = @LongAgo",
            new { hash = DefaultPasswordProvider.Hash(Current), LongAgo });
    }

    public Task DisposeAsync() => Task.CompletedTask;

    private Task<HttpResponseMessage> Change(string current, string newPassword, string? confirm = null, HttpClient? client = null) =>
        (client ?? _client).PostAsJsonAsync("/api/auth/change-password",
            new { currentPassword = current, newPassword, confirmPassword = confirm ?? newPassword });

    private async Task<(string Hash, DateTime? Time)> Stored(string userId = "helen")
    {
        await using var connection = fixture.Connect();
        return await connection.QuerySingleAsync<(string, DateTime?)>(
            "SELECT PasswordHash, PasswordUpdatedTime FROM AppUser WHERE UserId = @userId", new { userId });
    }

    private async Task AssertUnchanged(string userId = "helen") =>
        Assert.Equal((DefaultPasswordProvider.Hash(Current), (DateTime?)LongAgo), await Stored(userId));

    /// <summary>The 400's errors, keyed by field.</summary>
    private static async Task<Dictionary<string, string[]>> Errors(HttpResponseMessage response)
    {
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        return body.GetProperty("errors").Deserialize<Dictionary<string, string[]>>()!;
    }

    [Fact]
    public async Task Valid_change_stores_SHA256_of_the_new_password_and_the_time()
    {
        var before = DateTime.Now;

        var response = await Change(Current, NewPassword);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var (hash, time) = await Stored();
        Assert.Equal(DefaultPasswordProvider.Hash(NewPassword), hash);
        // GETDATE() on the same machine; datetime has ~3 ms precision.
        Assert.InRange(time!.Value, before.AddSeconds(-5), DateTime.Now.AddSeconds(5));
    }

    [Fact]
    public async Task After_a_change_only_the_new_password_signs_in()
    {
        await Change(Current, NewPassword);
        var anonymous = fixture.CreateClient();
        anonymous.DefaultRequestHeaders.Authorization = null;

        var withNew = await anonymous.PostAsJsonAsync("/api/auth/login", new { userId = "helen", password = NewPassword });
        var withOld = await anonymous.PostAsJsonAsync("/api/auth/login", new { userId = "helen", password = Current });

        Assert.Equal(HttpStatusCode.OK, withNew.StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, withOld.StatusCode);
    }

    [Fact]
    public async Task Changes_only_the_token_users_row()
    {
        await Change(Current, NewPassword);
        await AssertUnchanged("miles@example.com");
    }

    [Fact]
    public async Task Wrong_current_password_changes_nothing()
    {
        var response = await Change("wrong-Pass1", NewPassword);

        Assert.Equal(["目前密碼不正確"], (await Errors(response))["CurrentPassword"]);
        await AssertUnchanged();
    }

    [Fact]
    public async Task Wrong_current_password_is_400_not_401()
    {
        // The Angular app treats any 401 as "signed out" and would drop the session.
        var response = await Change("wrong-Pass1", NewPassword);
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task Current_password_is_checked_first()
    {
        var errors = await Errors(await Change("wrong-Pass1", "weak", "other"));

        Assert.Equal(["CurrentPassword"], errors.Keys);
        await AssertUnchanged();
    }

    [Theory]
    [InlineData("Ab1!xyz")]          // 7 characters, all 4 classes
    [InlineData("abcdefgh")]         // lowercase only
    [InlineData("abcdefg1")]         // 2 classes
    [InlineData("ABCDEFG!")]         // 2 classes
    [InlineData("1234567!")]         // 2 classes
    [InlineData("Abcdefgh")]         // 2 classes
    [InlineData("abcd efg1")]        // a space is not a symbol: 2 classes
    [InlineData("密碼密碼密碼a1")]    // Chinese counts toward the length only: 2 classes
    [InlineData("ÄÖÜäöüß1")]          // non-ASCII letters are not upper/lowercase English: 1 class
    public async Task Weak_new_password_is_rejected_with_the_policy_message(string weak)
    {
        var response = await Change(Current, weak);

        Assert.Equal([PasswordPolicy.Message], (await Errors(response))["NewPassword"]);
        await AssertUnchanged();
    }

    [Fact]
    public void Policy_message_is_bilingual()
    {
        Assert.StartsWith("密碼長度至少需 8 碼，且內容須至少包含四種字元的其中三種：大寫英文／小寫英文／數字／符號", PasswordPolicy.Message);
        Assert.Contains("at least 8 characters", PasswordPolicy.Message);
    }

    [Theory]
    [InlineData("Abcdefg1")]  // upper, lower, digit; exactly 8
    [InlineData("abcdefg1!")] // lower, digit, symbol
    [InlineData("ABCDEFG1~")] // upper, digit, symbol
    [InlineData("Abc defg!")] // upper, lower, symbol (and a space)
    [InlineData("Ab1!Ab1!")]  // all 4, exactly 8
    [InlineData("密碼Ab1!xyz")]
    public async Task Complex_new_password_is_accepted(string strong)
    {
        Assert.True(PasswordPolicy.IsComplex(strong));
        Assert.Equal(HttpStatusCode.OK, (await Change(Current, strong)).StatusCode);
        Assert.Equal(DefaultPasswordProvider.Hash(strong), (await Stored()).Hash);
    }

    [Theory]
    [InlineData("New-pass3")]
    [InlineData("new-pass2")] // differs only in case
    [InlineData("New-pass2 ")]
    public async Task Confirmation_mismatch_is_rejected(string confirm)
    {
        var response = await Change(Current, NewPassword, confirm);

        Assert.Equal(["新密碼與確認新密碼不一致"], (await Errors(response))["ConfirmPassword"]);
        await AssertUnchanged();
    }

    [Fact]
    public async Task Missing_fields_are_400()
    {
        var response = await _client.PostAsJsonAsync("/api/auth/change-password", new { currentPassword = Current });

        var errors = await Errors(response);
        Assert.Equal(["ConfirmPassword", "NewPassword"], errors.Keys.Order());
        await AssertUnchanged();
    }

    [Fact]
    public async Task Without_token_is_401()
    {
        var anonymous = fixture.CreateClient();
        anonymous.DefaultRequestHeaders.Authorization = null;

        Assert.Equal(HttpStatusCode.Unauthorized, (await Change(Current, NewPassword, client: anonymous)).StatusCode);
        await AssertUnchanged();
    }

    [Fact]
    public async Task Inactive_user_is_404_and_unchanged()
    {
        var client = Client(fixture, "miles@example.com");

        var response = await Change(Current, NewPassword, client: client);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        await AssertUnchanged("miles@example.com");
    }

    [Fact]
    public async Task No_password_hash_in_any_response()
    {
        var hashes = new[] { DefaultPasswordProvider.Hash(Current), DefaultPasswordProvider.Hash(NewPassword) };
        var responses = new[]
        {
            await Change("wrong-Pass1", NewPassword),
            await Change(Current, "weak"),
            await Change(Current, NewPassword, "other"),
            await Change(Current, NewPassword),
        };

        foreach (var response in responses)
        {
            var text = await response.Content.ReadAsStringAsync();
            Assert.DoesNotContain("hash", text, StringComparison.OrdinalIgnoreCase);
            Assert.All(hashes, hash => Assert.DoesNotContain(hash, text, StringComparison.OrdinalIgnoreCase));
        }
    }
}
