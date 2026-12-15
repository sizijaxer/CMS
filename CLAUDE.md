# CMS

CMS over an existing SQL Server database: .NET 9 API with Dapper (`src/CMS.API`), Angular 20 + PrimeNG 20 (`src/CMS.NG`).
UI text is Traditional Chinese. `database/*.sql` is the schema source of truth.

- Before adding a feature, read `spec/code-gen.convention.md` and copy the AppRole feature.
- Layout, setup, versions, AppRole rules, unimplemented parts: [docs/setup-notes.md](docs/setup-notes.md)

## Commands (from the repository root)

```powershell
dotnet run --project src\CMS.API
dotnet test src\CMS.sln
npm start --prefix src\CMS.NG
npm run build --prefix src\CMS.NG
```

Frontend tests, from `src\CMS.NG`: `npx ng test --watch=false --browsers=ChromeHeadless`

## Database safety

- The default connection is the real `CMS` database on `.\SQLEXPRESS`. Never write test data to it.
- For manual write checks, use a scratch database and override `ConnectionStrings__CMS`.

## Rules

- Do not upgrade `Microsoft.Data.SqlClient` (7.x) or `Swashbuckle.AspNetCore` (7.2.0). Keep all `@angular/*` on one version.
- Repositories use `IDbConnectionFactory` and are registered in `Program.cs`.
- Build LIKE patterns with `SqlHelper.ToLikePattern`.
- Controllers turn SQL errors into ProblemDetails with a Chinese `detail`, shown by `apiErrorMessage`: duplicate key 409,
  foreign key violation 400 on save, 409 on delete.
- Routes are kebab-case plurals: `/api/app-roles`, `/api/lookups/app-users`.
- Never return `AppUser.PasswordHash`.
- `p-confirmDialog` renders message strings as HTML. Use a `#message` template for user data.
- The sidebar follows PrimeNG Ultima, not `spec/ui-sample-*.png`, which are style references only.
