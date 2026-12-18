# CMS.API rules

## Always

- No password hash in any API request or response, and no password in any response.
- Every API endpoint needs a JWT, except the token usage report, which takes a report key (`docs/adr/0002`). Never
  answer 401 for a business error: the UI signs out on any 401.

## Conventions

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

## Row audit checklist

Copy AppRole; background is under RowAudit in `docs/feature-notes.md`.

- [ ] Every repository Insert / Update / Delete calls `IRowAuditWriter` (`LogInsertAsync` / `LogUpdateAsync` /
      `LogDeleteAsync`) with the real table name, passing the change's own connection and transaction, before the
      commit: a failed change leaves no audit row.
- [ ] Log a private `AuditRow` class holding exactly the table's columns in table order, read with
      `AuditSnapshot.ReadAsync`, not the API model. Insert: read it after. Update: before and after. Delete: before.
- [ ] Leave the other columns to the writer; never insert into `RowAudit` yourself.
- Exception: `TokenUsageMessage` is not audited (`docs/adr/0003`).

## Error handling checklist

- [ ] No try/catch for unexpected errors in controllers or repositories: `UseExceptionHandler` logs them in full and
      `UnhandledExceptionHandler` returns the generic 500. Catch only what has its own answer (duplicate key, foreign key).
- [ ] Never put exception text, a stack trace, SQL or connection details in a response. 401, 403 and validation
      responses stay as they are.
