using System.Data.Common;
using Microsoft.Data.SqlClient;

namespace CMS.API.Data;

public interface IDbConnectionFactory
{
    Task<DbConnection> OpenAsync();
}

public class SqlConnectionFactory(IConfiguration configuration) : IDbConnectionFactory
{
    private readonly string _connectionString = configuration.GetConnectionString("CMS")
        ?? throw new InvalidOperationException("Connection string 'CMS' is not configured.");

    public async Task<DbConnection> OpenAsync()
    {
        var connection = new SqlConnection(_connectionString);
        try
        {
            await connection.OpenAsync();
            return connection;
        }
        catch
        {
            await connection.DisposeAsync();
            throw;
        }
    }
}
