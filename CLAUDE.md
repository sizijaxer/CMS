# CMS

Full-stack CMS over an existing SQL Server database. UI text is Traditional Chinese.

| Path | Contents |
|------|----------|
| `database/*.sql` | Existing schema (source of truth; scripts start with `USE [CMS]`) |
| `spec/code-gen.convention.md` | Code generation convention. Read before adding a feature |
| `spec/*.spec.md`, `spec/feature-spec.template.md` | Sample feature specs and template |
| `spec/ui-sample-*.png` | UI style reference only, not content. `view` is a copy of `list` |
| `src/CMS.API` | .NET 9 Web API, Dapper (no EF), async |
| `src/CMS.API.Tests` | xUnit integration tests |
| `src/CMS.NG` | Angular 20 standalone components, PrimeNG 20 |

## Commands

Run from the repository root.

```powershell
dotnet run --project src\CMS.API     # http://localhost:5000, Swagger UI at /swagger
dotnet test src\CMS.sln
npm start --prefix src\CMS.NG        # http://localhost:4200
npm test --prefix src\CMS.NG         # Karma, watch mode
npm run build --prefix src\CMS.NG
```

Single headless frontend run, from `src\CMS.NG`: `npx ng test --watch=false --browsers=ChromeHeadless`

## Database safety

- The default connection string points at the real `CMS` database on `.\SQLEXPRESS`. Do not write test data to it.
- `CmsApiFixture` creates a `CMS_Test_{guid}` database from `database/auth.sql` (with `USE` removed) and drops it
  afterwards. It needs permission to create databases. `CMS_TEST_SERVER` selects another server.
- For manual write checks, use a scratch database and override `ConnectionStrings__CMS`.

## Backend

- Keep `Microsoft.Data.SqlClient` on 7.x while targeting .NET 9. 8.0.0 only ships a .NET 10 build and throws
  `PlatformNotSupportedException` here. `Swashbuckle.AspNetCore` is fixed at 7.2.0.
- Repositories open connections through `IDbConnectionFactory`. Register new repositories in `Program.cs`.
- Build LIKE patterns with `SqlHelper.ToLikePattern`, which escapes wildcards.
- Controllers turn SQL errors into ProblemDetails with a Chinese `detail`: duplicate key 409, foreign key violation
  400 on save or 409 on delete. The frontend shows `detail` through `apiErrorMessage`.
- Routes are kebab-case plurals: `/api/app-roles`, `/api/lookups/app-users`.
- Never return `AppUser.PasswordHash`.
- CORS allows any port on localhost only.

## Frontend

- No API proxy. The base URL is `apiUrl` in `src/environments/`, imported as `@env/environment`.
  `environment.ts` (production) still points at localhost.
- Features live in `src/app/features/{table-plural}/`; models, services and utils in `src/app/core/`.
- Routes are lazy-loaded in `app.routes.ts`; route params bind to component inputs. Menu entries are `navGroups` in `app.ts`.
- The sidebar (`app.html`, `app.scss`) follows the PrimeNG Ultima template (https://ultima.primeng.org), not
  `spec/ui-sample-*.png`: white panel, always-open section headings, round edge button that hides the menu.
- `.page-header`, `.card` and `.field` in `styles.scss` are the shared page layout.
- PrimeNG renders a `p-confirmDialog` message string as HTML. Use a `#message` template for user data.
- Keep all `@angular/*` packages, including `@angular/animations`, on the same version, or npm install fails.

## Features

### AppRole (`系統管理 Admin\角色 AppRole`)

Reference implementation for new features: list with filters, view, add, edit, delete, with tests on both sides.

- The primary key is `RoleId` (string), not `pkid`. It identifies the role in URLs and in the `PUT` body, and cannot
  be changed after creation. It may not contain `/` or be `.` or `..`; the rule is in both `AppRoleRequest` and `AppRoleForm`.
- Users (`AppUserRole`) are saved as `UserIds: List<string>`, since the junction table references `AppUser.UserId`.
- A role that still has users cannot be deleted (409).
- `Description` is optional, following the schema rather than the UI sample.

## Not implemented

- Authentication and authorization: the API is open.
- `RowAudit` logging: it requires a user name, so it depends on authentication.
