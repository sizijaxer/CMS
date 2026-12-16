# CMS

.NET 9 + Dapper API (`src/CMS.API`) and Angular 20 + PrimeNG 20 UI (`src/CMS.NG`, Traditional Chinese) over an
existing SQL Server database. `database/*.sql` is the schema source of truth.

## Always

- `CMS` on `.\SQLEXPRESS` holds real data: never write to it. Manual write checks: `docs/setup-notes.md`.
- No password hash in any API request or response, and no password in any response.
- Every API endpoint needs a JWT. Never answer 401 for a business error: the UI signs out on any 401.
- Before upgrading a package, read "Package versions" in `docs/setup-notes.md`.

## Commands (repository root)

```powershell
dotnet run --project src\CMS.API ; dotnet test src\CMS.sln
npm start --prefix src\CMS.NG ; npm run build --prefix src\CMS.NG
cd src\CMS.NG ; npx ng test --watch=false --browsers=ChromeHeadless
```

## Read when needed

- New feature: `spec/code-gen.convention.md`, then copy AppRole.
- AppRole, AppUser, Course, FeaturedPromoItem, Auth (login, tokens, roles, profile, passwords): `docs/feature-notes.md`.
- Ports, test and scratch databases, versions, what is not implemented: `docs/setup-notes.md`.
