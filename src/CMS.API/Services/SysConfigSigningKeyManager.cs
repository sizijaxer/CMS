using Microsoft.IdentityModel.Protocols;
using Microsoft.IdentityModel.Protocols.OpenIdConnect;

namespace CMS.API.Services;

/// <summary>
/// Gives JwtBearer the signing key from SysConfig. JwtBearer asks for its configuration on every request; the key is
/// cached for <see cref="CacheDuration"/>, so a changed key is accepted (and the old one refused) within that time.
/// A missing or short key is not cached: every token is refused until it is fixed.
/// </summary>
public class SysConfigSigningKeyManager(ISigningKeySource keys, TimeProvider time)
    : IConfigurationManager<OpenIdConnectConfiguration>
{
    public static readonly TimeSpan CacheDuration = TimeSpan.FromMinutes(1);

    private readonly SemaphoreSlim _lock = new(1, 1);
    private OpenIdConnectConfiguration? _cached;
    private DateTimeOffset _expires;

    public async Task<OpenIdConnectConfiguration> GetConfigurationAsync(CancellationToken cancel)
    {
        if (_cached is { } fresh && time.GetUtcNow() < _expires)
            return fresh;

        await _lock.WaitAsync(cancel);
        try
        {
            if (_cached is { } other && time.GetUtcNow() < _expires)
                return other;

            var configuration = new OpenIdConnectConfiguration();
            if (await keys.ReadKeyAsync() is { } key)
            {
                configuration.SigningKeys.Add(key);
                _expires = time.GetUtcNow() + CacheDuration;
                _cached = configuration;
            }
            return configuration;
        }
        finally
        {
            _lock.Release();
        }
    }

    // A token that fails is not a reason to read the database again.
    public void RequestRefresh() { }
}
