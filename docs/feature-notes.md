# Feature notes

Behavior that is not obvious from the code, by feature. Specs are in `spec/{sub-system}/`.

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
- The list edits cells in place: double-click opens the editor, leaving it (or Enter) saves, Escape cancels. 主代碼,
  簡介代碼, 原廠 and 課程群組 are read-only there. Because `PUT` takes the whole course and the list has no long text,
  a save first reads `GET /api/courses/{id}` and sends that with the one change. A failed save puts the old value back.
  PrimeNG's `pEditableColumn` is not used: it opens on a single click.

## FeaturedPromoItem (`首頁 Home\上稿作業 FeaturedPromoItem`)

Custom page, not the usual list/detail/form. Spec: `spec/custom/FeaturedPromoItem/`.

- One center (tab) and one Monday-to-Sunday week at a time, with three slots a day. There is no "get all" endpoint: the table
  has over 30,000 rows. `POST /query` needs both `trainingCenterPkid` and `weekOf` (any date in the week).
- A date, center and slot hold at most one item (unique index; 409). The date and center are fixed after creation, and `PUT` ignores the slot.
- `PUT /{id}/slot` moves an item within its day and swaps it with the item already there, in one `UPDATE` so the unique index holds.
- `GET /api/lookups/promotions?promoCode=` returns at most 20 matches, the exact one first. The form relies on that to accept a code typed in full.
- While the inline form is open, the other rows, the tabs and the week buttons are disabled.
