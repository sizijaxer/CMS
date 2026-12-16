# CMS

CMS over an existing SQL Server database: .NET 9 API with Dapper (`src/CMS.API`), Angular 20 + PrimeNG 20 (`src/CMS.NG`).
UI text is Traditional Chinese. `database/*.sql` is the schema source of truth.

## Always

- The default connection is the real `CMS` database on `.\SQLEXPRESS`. Never write test data to it. For manual write
  checks, use a scratch database and override `ConnectionStrings__CMS`.
- Never return `AppUser.PasswordHash`.
- Do not upgrade packages before reading "Package versions" in `docs/setup-notes.md`; several are pinned.

## Commands (from the repository root)

```powershell
dotnet run --project src\CMS.API
dotnet test src\CMS.sln
npm start --prefix src\CMS.NG
npm run build --prefix src\CMS.NG
```

Frontend tests, from `src\CMS.NG`: `npx ng test --watch=false --browsers=ChromeHeadless`

## Read when needed

- Backend or frontend code: `src/CMS.API/CLAUDE.md`, `src/CMS.NG/CLAUDE.md` (load by themselves once you read a file there)
- Adding a feature: `spec/code-gen.convention.md`, both files above, then copy the AppRole feature
- Changing AppRole, AppUser, Course or FeaturedPromoItem: `docs/feature-notes.md`
- Layout, ports, test database, versions, what is not implemented: `docs/setup-notes.md`
