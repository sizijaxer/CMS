# CMS.API rules

- Repositories use `IDbConnectionFactory` and are registered in `Program.cs`. Dapper only, no EF.
- Build LIKE patterns with `SqlHelper.ToLikePattern`.
- Controllers turn SQL errors into ProblemDetails with a Chinese `detail`: duplicate key 409, foreign key violation
  400 on save, 409 on delete.
- Routes are kebab-case plurals: `/api/app-roles`, `/api/lookups/app-users`.
- Authorization is global; `[AllowAnonymous]`, `[Authorize(Roles = RoleNames.Admin)]` or
  `[Authorize(AuthenticationSchemes = ReportKeyAuthentication.Scheme)]` must also be listed in `AuthorizationTests`.
- A new page goes in `MenuPages`, or no menu item can open it. Set `AdminOnly` when its API needs the Admin role.
- Tests are in `../CMS.API.Tests`: integration tests through `CmsApiFixture`, against a throwaway database. Its
  clients send an Admin token.
