# Setup notes

Setup details, one-time context and feature background moved out of `CLAUDE.md`.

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

## Running locally

- API: http://localhost:5000, Swagger UI at `/swagger`. Frontend: http://localhost:4200.
- `npm test --prefix src\CMS.NG` runs Karma in watch mode.
- There is no API proxy. The base URL is `apiUrl` in `src/environments/`, imported as `@env/environment`.
  `environment.ts` (production) still points at localhost.
- CORS allows any port on localhost only.

## Test database

- `CmsApiFixture` creates a `CMS_Test_{guid}` database from `database/admin.sql` and `course.sql` (with `USE` removed; a table already created by an earlier script is skipped) and drops it
  afterwards. It needs permission to create databases. `CMS_TEST_SERVER` selects another server.

## Package versions

- Keep `Microsoft.Data.SqlClient` on 7.x while targeting .NET 9. 8.0.0 only ships a .NET 10 build and throws
  `PlatformNotSupportedException` here.
- `Swashbuckle.AspNetCore` is fixed at 7.2.0.
- Keep all `@angular/*` packages, including `@angular/animations`, on the same version, or npm install fails.

## Frontend structure

- Features live in `src/app/features/{table-plural}/`; models, services and utils in `src/app/core/`.
- Routes are lazy-loaded in `app.routes.ts`; route params bind to component inputs. Menu entries are `navGroups` in `app.ts`.
- The sidebar (`app.html`, `app.scss`) follows the PrimeNG Ultima template (https://ultima.primeng.org), not
  `spec/ui-sample-*.png`: white panel, always-open section headings, round edge button that hides the menu.
- `.page-header`, `.card` and `.field` in `styles.scss` are the shared page layout.

## AppRole (`系統管理 Admin\角色 AppRole`)

Reference implementation for new features: list with filters, view, add, edit, delete, with tests on both sides.

- The primary key is `RoleId` (string), not `pkid`. It identifies the role in URLs and in the `PUT` body, and cannot
  be changed after creation. It may not contain `/` or be `.` or `..`; the rule is in both `AppRoleRequest` and `AppRoleForm`.
- Users (`AppUserRole`) are saved as `UserIds: List<string>`, since the junction table references `AppUser.UserId`.
- A role that still has users cannot be deleted (409).
- `Description` is optional, following the schema rather than the UI sample.

## AppUser (`系統管理 Admin\使用者 AppUser`)

- The primary key is `UserId` (string), as for AppRole; it cannot be changed after creation. A user that still has roles cannot be deleted (409).
- `PasswordHash` is backend only: not in any API model, lookup or Angular model. Create stores the SHA-256 (lowercase hex, unsalted)
  of `defaultPassword` from the JSON in `SysConfig` where `configKey = 'appConfig'`, and sets `PasswordUpdatedTime`. If that is missing
  the API answers 500 and saves nothing. Update never touches either column.
- `POST /api/app-users/{id}/reset-password` sets the default password again. There is no button for it in the UI.
- The test fixture seeds `SysConfig` with `{"defaultPassword":"Test@1234"}`.

## Course (`課程管理 Course\課程 Course`)

- `CourseId` is unique (`IX_Course_UniqueCourseId`, added to `database/course.sql`) and cannot be changed after
  creation: `CourseRecomm` refers to courses by that text, with no foreign key, and is already full of dangling rows.
- Delete is refused (409) while `CourseFAQ`, `CourseRelatedLink` or `HotCourse` rows exist. `CourseInCertification`
  and `CourseJobCategories` cascade. `CourseRecomm` is neither checked nor touched.
- The text columns (`Outline`, `Objective`, `Note`, ...) hold HTML in places. The detail page shows them as plain text.
- The list endpoint leaves the long text out (about 2.4 MB in total); `GET /api/courses/{id}` returns it.
- One existing course (`NINS-1`) has a 下架日期 before its 上架日期, which the API refuses on save.

## Not implemented

- Authentication and authorization: the API is open.
- `RowAudit` logging: it requires a user name, so it depends on authentication.
