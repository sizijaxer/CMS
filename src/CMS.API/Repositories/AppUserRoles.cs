using System.Data.Common;
using Dapper;

namespace CMS.API.Repositories;

/// <summary>Writes AppUserRole rows, for the AppUser and the AppRole side.</summary>
internal static class AppUserRoles
{
    /// <summary>
    /// Stores each id as AppUser and AppRole spell it, not as the request does: the foreign keys ignore case, but
    /// the login token takes its roles from these rows and the role checks do not. An unknown id is stored as
    /// sent, so that the foreign key refuses it.
    /// </summary>
    public static Task<int> InsertAsync(
        DbConnection connection, DbTransaction transaction, IEnumerable<(string UserId, string RoleId)> rows) =>
        connection.ExecuteAsync("""
            INSERT INTO AppUserRole (UserId, RoleId)
            SELECT COALESCE((SELECT UserId FROM AppUser WHERE UserId = @UserId), @UserId),
                   COALESCE((SELECT RoleId FROM AppRole WHERE RoleId = @RoleId), @RoleId)
            """,
            rows.Select(row => new { row.UserId, row.RoleId }),
            transaction);
}
