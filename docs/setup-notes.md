# Setup notes

Setup details and one-time context. Code rules are in the `CLAUDE.md` files; feature background is in `feature-notes.md`.

## Repository layout

| Path | Contents |
|------|----------|
| `database/*.sql` | Existing schema (source of truth; scripts start with `USE [CMS]`) |
| `spec/code-gen.convention.md` | Code generation convention |
| `spec/*.spec.md`, `spec/feature-spec.template.md` | Sample feature specs and template |
| `spec/ui-sample-*.png` | UI style reference only, not content. `view` is a copy of `list` |
| `src/CMS.API` | .NET 9 Web API, Dapper (no EF), async |
| `src/CMS.API.Tests` | xUnit integration tests |
| `src/CMS.NG` | Angular 20 standalone components, PrimeNG 20 |
| `tools/token-report` | Claude Code token usage hook, its installer, a sample transcript and Pester tests |

## Running locally

From the repository root:

```powershell
dotnet run --project src\CMS.API ; dotnet test src\CMS.sln
npm start --prefix src\CMS.NG ; npm run build --prefix src\CMS.NG
cd src\CMS.NG ; npx ng test --watch=false --browsers=ChromeHeadless
Import-Module Pester -RequiredVersion 3.4.0 ; Invoke-Pester tools\token-report   # Windows PowerShell 5.1
```

- API: http://localhost:5000, Swagger UI at `/swagger`. Frontend: http://localhost:4200.
- `npm test --prefix src\CMS.NG` runs Karma in watch mode.
- There is no API proxy. The base URL is `apiUrl` in `src/environments/`, imported as `@env/environment`.
  `environment.ts` (production) still points at localhost.
- CORS allows any port on localhost only.

## Test database

- `CmsApiFixture` creates a `CMS_Test_{guid}` database from `database/admin.sql`, `course.sql`, `promotion.sql`, `menu.sql` and `token-usage.sql` (with `USE` removed; a table or constraint already created by an earlier script is skipped) and drops it
  afterwards. It needs permission to create databases. `CMS_TEST_SERVER` selects another server.

## Manual checks (scratch database)

To try a change in the browser without writing to `CMS`:

- The developer may already have the API on 5000 and `ng serve` on 4200, against `CMS`. Leave them running and use
  other ports, for example 5055 and 4300. That API also locks `bin\Debug`: run the tests with `-c Release`.
- Create a scratch database and run `database/admin.sql`, `course.sql`, `promotion.sql`, `menu.sql` and `token-usage.sql` (UTF-8: `-f 65001`)
  with the `USE` line removed. Shared tables appear in more than one script, so "already exists" errors (Msg 2714) are expected. Run
  `sqlcmd` from PowerShell; Git Bash mangles its options. Seed rows like `CmsApiFixture.ResetDataAsync`. To sign in,
  `appConfig` needs a `symmetricSecurityKey` of 32+ characters and a user a `PasswordHash` (SHA-256, lowercase hex).
- API: build to its own folder (`dotnet build src\CMS.API -o <dir>`, since a running API locks `bin\Debug`), then
  set `ConnectionStrings__CMS` and `ASPNETCORE_URLS` and run `dotnet <dir>\CMS.API.dll`.
- Frontend: `apiUrl` is fixed at build time. Copy `src\CMS.NG` without `node_modules`, link `node_modules` with a
  junction, point `environment.development.ts` at the scratch API and run `npx ng serve --port 4300`.
- Drop the scratch database afterwards.

## SonarQube scan

Needs `dotnet-sonarscanner` (global tool) and an analysis token in `$env:SONAR_TOKEN`, never in a file. Without the coverage
reports the quality gate fails on new code. From the repository root, in this order:

```powershell
dotnet sonarscanner begin /k:"sizijaxer-CMS" /n:"sizijaxer-CMS" /d:sonar.projectDescription="sizijaxer-CMS" `
  /d:sonar.host.url="<server>" /d:sonar.token="$env:SONAR_TOKEN" /d:sonar.projectBaseDir="$PWD" `
  /d:sonar.exclusions="**/node_modules/**,**/dist/**,**/.angular/**,**/bin/**,**/obj/**" `
  /d:sonar.cs.opencover.reportsPaths="src/CMS.API.Tests/TestResults/sonar/**/coverage.opencover.xml" `
  /d:sonar.javascript.lcov.reportPaths="src/CMS.NG/coverage/lcov.info"
dotnet build src\CMS.sln -c Release --no-incremental
Remove-Item -Recurse -Force src\CMS.API.Tests\TestResults\sonar -ErrorAction SilentlyContinue
dotnet test src\CMS.API.Tests -c Release --no-build --collect "XPlat Code Coverage;Format=opencover" `
  --results-directory src\CMS.API.Tests\TestResults\sonar
Push-Location src\CMS.NG
npx ng test --watch=false --browsers=ChromeHeadless --code-coverage --karma-config karma.coverage.conf.js
Pop-Location
dotnet sonarscanner end /d:sonar.token="$env:SONAR_TOKEN"
```
## Package versions

- Keep `Microsoft.Data.SqlClient` on 7.x while targeting .NET 9. 8.0.0 only ships a .NET 10 build and throws
  `PlatformNotSupportedException` here.
- `Swashbuckle.AspNetCore` is fixed at 7.2.0.
- Keep all `@angular/*` packages, including `@angular/animations`, on the same version, or npm install fails.

## Not implemented

- Role checks on the business APIs (PublishStatus, Partner, CourseGroup, Course, FeaturedPromoItem): they accept any
  signed-in user.
