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
- `POST /api/app-users/{id}/reset-password` sets the default password again (read from `SysConfig` per request) and
  `PasswordUpdatedTime`; 204, no body. Admin role only (`[Authorize(Roles = "Admin")]`, 403 otherwise). The edit form
  shows 重設為預設密碼 to Admins only and confirms first; it sends only the UserId.
- The test fixture seeds `SysConfig` with `{"defaultPassword":"Test@1234"}`.

## Course (`課程管理 Course\課程 Course`)

- `CourseId` is unique (`IX_Course_UniqueCourseId`, added to `database/course.sql`) and cannot be changed after
  creation: `CourseRecomm` refers to courses by that text, with no foreign key, and is already full of dangling rows.
- Delete is refused (409) while `CourseFAQ`, `CourseRelatedLink` or `HotCourse` rows exist. `CourseInCertification`
  and `CourseJobCategories` cascade. `CourseRecomm` is neither checked nor touched.
- The text columns (`Outline`, `Objective`, `Note`, ...) hold HTML in places. The detail page shows them as plain text.
- The list endpoint leaves the long text out (about 2.4 MB in total); `GET /api/courses/{id}` returns it.
- One existing course (`NINS-1`) has a 下架日期 before its 上架日期, which the API refuses on save.

## FeaturedPromoItem (`首頁 Home\上稿作業 FeaturedPromoItem`)

Custom page, not the usual list/detail/form. Spec: `spec/custom/FeaturedPromoItem/`.

- One center (tab) and one Monday-to-Sunday week at a time, with three slots a day. There is no "get all" endpoint: the table
  has over 30,000 rows. `POST /query` needs both `trainingCenterPkid` and `weekOf` (any date in the week).
- A date, center and slot hold at most one item (unique index; 409). The date and center are fixed after creation, and `PUT` ignores the slot.
- `PUT /{id}/slot` moves an item within its day and swaps it with the item already there, in one `UPDATE` so the unique index holds.
- `GET /api/lookups/promotions?promoCode=` returns at most 20 matches, the exact one first. The form relies on that to accept a code typed in full.
- While the inline form is open, the other rows, the tabs and the week buttons are disabled.

## Login (`POST /api/auth/login`)

- Body `{ userId, password }`; returns `{ userId, userName, accessToken }`. UserId must match exactly (ordinal: the column
  collation ignores case and `=` ignores trailing spaces), `IsActive = 1`, and `PasswordHash` = SHA-256 lowercase hex of the
  password. Every failure is the same 401 "帳號或密碼錯誤 (invalid credentials)".
- The JWT is HS256, signed with `symmetricSecurityKey` from the `appConfig` JSON in `SysConfig`, read on every login. A
  missing key, or one under 32 bytes, is 500. Claims: `sub` = UserId, `name` = UserName, `role` = an array of every
  `AppUserRole.RoleId` (left out when there are none), `iat`/`nbf`/`exp` with a 24-hour lifetime. No issuer or audience.
- Every controller needs a bearer token (`MapControllers().RequireAuthorization()`); only login is `[AllowAnonymous]`.
  `GET /api/auth/me` returns the caller from the token. Swagger itself stays public. The validation key comes from
  `SysConfig` through `SysConfigSigningKeyManager`, cached for 1 minute, so a changed key takes up to a minute to apply
  to validation (login uses it at once). A missing key is not cached and every token is refused. HS256 only, `exp`
  required, 1-minute clock skew, claims kept as issued (`MapInboundClaims = false`, `RoleClaimType = "role"`).
  A token stays valid for its 24 hours even if the user is deactivated.
- Swagger UI has an Authorize button: paste the `accessToken`.
- The test fixture seeds the key `test-signing-key-0123456789abcdef`, and its clients send a token for helen (Admin)
  by default; clear `DefaultRequestHeaders.Authorization` to test anonymous calls.
- Roles are enforced only on AppUser reset-password (Admin). Any other endpoint, including the other Admin pages' API,
  accepts any signed-in user. Roles come from the token, so a role change takes effect at the next login.
- `PUT /api/auth/profile` `{ userName }` renames the token's user (`sub`, exact match) and returns `{ userId, userName }`.
  The body has no other member, so a UserId or roles sent with it are ignored. The name is trimmed, then required and at
  most 200 characters (400). An inactive or unknown user is 404. The token's `name` (and so `GET /api/auth/me`) keeps
  the old name until the next login.
- `POST /api/auth/change-password` `{ currentPassword, newPassword, confirmPassword }` for the token's user; 204, no body.
  Checks in order, each a 400 validation problem keyed by property (`CurrentPassword`, `NewPassword`,
  `ConfirmPassword`) that changes nothing: the current password, `PasswordPolicy` (8+ characters, 3 of A–Z / a–z /
  0–9 / ASCII symbols; a space or Chinese counts toward length only), and the confirmation. Never 401, which the app
  treats as signed out. Sets `PasswordHash` and `PasswordUpdatedTime = GETDATE()`, only while the hash is still the
  one checked. Inactive or unknown users get 404. The token stays valid; there is no rate limit on wrong passwords.

## Login page and session (Angular)

- `/login` is the only public route; the others sit under `authGuard`, which needs a token in session storage
  (`auth.profile`) that is not past its `exp`, and otherwise opens `/login?returnUrl=...`. Login only follows a
  `returnUrl` inside the app.
- `authInterceptor` adds `Authorization: Bearer` to requests under `apiUrl` only. A 401 from any of them but login
  clears all of session storage (saved list filters too) and opens the login page. Logout does the same; so does a
  new login, so one user's filters never carry over to the next.
- The sidebar shows the user name and a logout button. 系統管理 Admin (`adminOnly` in `navGroups`) shows only when the
  token's `role` claims include `Admin` (case-sensitive). That hides the menu; the pages are still reachable by URL.
- `/` opens 角色 AppRole for an Admin and 合作廠商 Partner for anyone else.
- 我的資料 My Profile (`/profile`, linked from the user name in the sidebar) shows UserId and the token's roles read-only
  and saves UserName; on success the sidebar and `auth.profile` in session storage get the new name, the token does not.
  Its 變更密碼 card checks the same rule in `core/utils/password.util.ts` (keep it in step with `PasswordPolicy`) and
  shows the API's field errors under their inputs.
