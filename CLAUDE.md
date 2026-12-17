# CMS

.NET 9 + Dapper API (`src/CMS.API`) and Angular 20 + PrimeNG 20 UI (`src/CMS.NG`, Traditional Chinese) over an
existing SQL Server database. `database/*.sql` is the schema source of truth.

## Always

- `CMS` on `.\SQLEXPRESS` holds real data: never write to it. Manual write checks: `docs/setup-notes.md`.
- No password hash in any API request or response, and no password in any response.
- Every API endpoint needs a JWT, except the token usage report, which takes a report key (`docs/adr/0002`). Never
  answer 401 for a business error: the UI signs out on any 401.
- Browse the web with gstack's `/browse` skill, never `mcp__claude-in-chrome__*` tools.

## Commands (repository root)

```powershell
dotnet run --project src\CMS.API ; dotnet test src\CMS.sln
npm start --prefix src\CMS.NG ; npm run build --prefix src\CMS.NG
cd src\CMS.NG ; npx ng test --watch=false --browsers=ChromeHeadless
Import-Module Pester -RequiredVersion 3.4.0 ; Invoke-Pester tools\token-report   # Windows PowerShell 5.1
```

## Read before you start

- Any API or UI change, plans and reviews included: `src/CMS.API/CLAUDE.md` or `src/CMS.NG/CLAUDE.md`. They hold the
  required row audit and error handling checklists.
- New feature: also `spec/code-gen.convention.md`, then copy AppRole.
- Existing feature (AppRole, AppUser, Course, FeaturedPromoItem, Auth, Menu, RowAudit, token usage): its section in
  `docs/feature-notes.md`.
- Package upgrade, ports, test or scratch database, SonarQube, what is not implemented: `docs/setup-notes.md`.

## Agent skills

- Issue tracker: GitHub Issues on `sizijaxer/CMS` (public), through `gh`. See `docs/agents/issue-tracker.md`.
- Triage labels: the five defaults, plus `spec` on spec issues. See `docs/agents/triage-labels.md`.
- Domain docs: single-context, `GLOSSARY.md` and `docs/adr/`. See `docs/agents/domain.md`.
