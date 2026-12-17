# CMS

.NET 9 + Dapper API (`src/CMS.API`) and Angular 20 + PrimeNG 20 UI (`src/CMS.NG`, Traditional Chinese) over an
existing SQL Server database. `database/*.sql` is the schema source of truth.

## Always

- `CMS` on `.\SQLEXPRESS` holds real data: never write to it. Manual write checks: `docs/setup-notes.md`.
- No password hash in any API request or response, and no password in any response.
- Every API endpoint needs a JWT, except the token usage report, which takes a report key (`docs/adr/0002`). Never
  answer 401 for a business error: the UI signs out on any 401.
- Before upgrading a package, read "Package versions" in `docs/setup-notes.md`.

## Cross-Cutting Conventions

Checklist for every feature. Copy AppRole; background is in `docs/feature-notes.md`.

Row Audit, API:
- [ ] Every repository Insert / Update / Delete calls `IRowAuditWriter` (`LogInsertAsync` / `LogUpdateAsync` /
      `LogDeleteAsync`) with the real table name, passing the change's own connection and transaction, before the
      commit: a failed change leaves no audit row.
- [ ] Log a private `AuditRow` class holding exactly the table's columns in table order, read with
      `AuditSnapshot.ReadAsync`, not the API model. Insert: read it after. Update: before and after. Delete: before.
- Exception: `TokenUsageMessage` is not audited (`docs/adr/0003`).
- The writer fills the rest; never insert into `RowAudit` yourself. ActionDesc = first string column (Insert / Delete;
  `AppRoleMenuItem` passes its own `description`) or comma-separated changed column names (Update; no change, no row).
  PrimaryKeyValues = pkid as a string. UserName = the JWT `name`, else `system`. RowAudit's own `pkid` is IDENTITY.

Row Audit, UI:
- [ ] Every detail and edit form page has `<app-row-audit-badge tableName="..." [pkid]="..." />` (`RowAuditBadge`) right
      after the `<h1>` in `.page-header` (our toolbar; there is no `p-toolbar`), only once the record is loaded. It shows the
      latest change and opens the full trail (`GET /api/row-audits?tableName=&pkid=`).

Exceptions:
- [ ] No try/catch for unexpected errors in controllers or repositories: `UseExceptionHandler` logs them in full and
      `UnhandledExceptionHandler` returns the generic 500. Catch only what has its own answer (duplicate key, foreign key).
- [ ] Never put exception text, a stack trace, SQL or connection details in a response. 401, 403 and validation
      responses stay as they are.
- [ ] In Angular, `authInterceptor` shows the toast for any 5xx and sends a 401 to Login. Pages toast their other
      failures with `showApiError`, which skips 5xx; validation errors stay on the form.

## Commands (repository root)

```powershell
dotnet run --project src\CMS.API ; dotnet test src\CMS.sln
npm start --prefix src\CMS.NG ; npm run build --prefix src\CMS.NG
cd src\CMS.NG ; npx ng test --watch=false --browsers=ChromeHeadless
Import-Module Pester -RequiredVersion 3.4.0 ; Invoke-Pester tools\token-report   # Windows PowerShell 5.1
```

## Read when needed

- New feature: `spec/code-gen.convention.md`, then copy AppRole.
- AppRole, AppUser, Course, FeaturedPromoItem, Auth (login, tokens, roles, profile, passwords): `docs/feature-notes.md`.
- Ports, test and scratch databases, versions, what is not implemented: `docs/setup-notes.md`.

## gstack

Use the `/browse` skill from gstack for all web browsing. Never use `mcp__claude-in-chrome__*` tools.

## Agent skills

### Issue tracker

Issues and specs live in GitHub Issues on `sizijaxer/CMS` (public), through the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

The five default labels: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. Spec issues also get `spec`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` and `docs/adr/` at the root, created when first needed. See `docs/agents/domain.md`.
