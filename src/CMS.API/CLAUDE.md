# CMS.API rules

- Repositories use `IDbConnectionFactory` and are registered in `Program.cs`. Dapper only, no EF.
- Build LIKE patterns with `SqlHelper.ToLikePattern`.
- Controllers turn SQL errors into ProblemDetails with a Chinese `detail`: duplicate key 409, foreign key violation
  400 on save, 409 on delete.
- Let other exceptions through: `UseExceptionHandler` logs them and `UnhandledExceptionHandler` answers a generic 500.
  Never put exception text in a response.
- Routes are kebab-case plurals: `/api/app-roles`, `/api/lookups/app-users`.
- Authorization is global; `[AllowAnonymous]` or `[Authorize(Roles = ...)]` must also be listed in `AuthorizationTests`.
- Tests are in `../CMS.API.Tests`: integration tests through `CmsApiFixture`, against a throwaway database. Its
  clients send an Admin token.
