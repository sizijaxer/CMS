using CMS.API.Repositories;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Tokens;

namespace CMS.API.Services;

public interface IAccessTokenService
{
    /// <exception cref="SigningKeyNotConfiguredException">The signing key is missing or unusable.</exception>
    Task<string> CreateTokenAsync(AuthenticatedUser user);
}

public class AccessTokenService(ISigningKeySource keys, TimeProvider time) : IAccessTokenService
{
    public static readonly TimeSpan Lifetime = TimeSpan.FromHours(24);

    public async Task<string> CreateTokenAsync(AuthenticatedUser user)
    {
        // Read on every login, so a changed key is used at once.
        var key = await keys.ReadKeyAsync() ?? throw new SigningKeyNotConfiguredException();

        var now = time.GetUtcNow().UtcDateTime;
        var descriptor = new SecurityTokenDescriptor
        {
            Claims = new Dictionary<string, object>
            {
                [JwtRegisteredClaimNames.Sub] = user.UserId,
                [JwtRegisteredClaimNames.Name] = user.UserName,
                [PasswordGate.StampClaim] = PasswordGate.Stamp(user.PasswordUpdatedTime),
            },
            IssuedAt = now,
            NotBefore = now,
            Expires = now + Lifetime,
            SigningCredentials = new SigningCredentials(key, SecurityAlgorithms.HmacSha256),
        };

        // One "role" entry per AppUserRole.RoleId, always written as an array; left out when the user has none.
        if (user.RoleIds.Count > 0)
            descriptor.Claims["role"] = user.RoleIds.ToArray();

        return new JsonWebTokenHandler().CreateToken(descriptor);
    }
}
