# Feature notes

Behavior that is not obvious from the code, by feature. Specs are in `spec/{sub-system}/`.

## AppRole (`系統管理 Admin\角色 AppRole`)

Reference implementation for new features: list with filters, view, add, edit, delete, with tests on both sides.

- The primary key is `RoleId` (string), not `pkid`. It identifies the role in URLs and in the `PUT` body, and cannot
  be changed after creation. It may not contain `/` or be `.` or `..`; the rule is in both `AppRoleRequest` and `AppRoleForm`.
- Users (`AppUserRole`) are saved as `UserIds: List<string>`, since the junction table references `AppUser.UserId`.
- A role that still has users cannot be deleted (409). Deleting a role also removes its menu assignments.
- `Description` is optional, following the schema rather than the UI sample.

## AppUser (`系統管理 Admin\使用者 AppUser`)

- The primary key is `UserId` (string), as for AppRole; it cannot be changed after creation. A user that still has roles cannot be deleted (409).
- `PasswordHash` is backend only: not in any API model, lookup or Angular model. Create stores the SHA-256 (lowercase hex, unsalted)
  of `defaultPassword` from the JSON in `SysConfig` where `configKey = 'appConfig'`, and sets `PasswordUpdatedTime`. If that is missing
  the API answers 500 and saves nothing. Update never touches either column.
- `POST /api/app-users/{id}/reset-password` sets the default password again. The edit form's
  重設為預設密碼 shows to Admins, confirms, and sends only the UserId. It ends the user's sessions at once, and they must
  change the password after the next login (Auth, "Default password").
- The test fixture seeds `SysConfig` with `{"defaultPassword":"Test@1234"}`.

## Course (`課程管理 Course\課程 Course`)

- `CourseId` is unique (`IX_Course_UniqueCourseId`, added to `database/course.sql`) and cannot be changed after
  creation: `CourseRecomm` refers to courses by that text, with no foreign key, and is already full of dangling rows.
- Delete is refused (409) while `CourseFAQ`, `CourseRelatedLink` or `HotCourse` rows exist. `CourseInCertification`
  and `CourseJobCategories` cascade. `CourseRecomm` is neither checked nor touched.
- The text columns (`Outline`, `Objective`, `Note`, ...) hold HTML in places. The detail page shows them as plain text.
- 匯出 PDF prints a customer sheet from the browser (`docs/designs/course-pdf.md`). Only 上架中 (`PublishStatus` pkid 2) within its dates
  can be exported; a new published status would need `ON_SALE_STATUS_PKID` changed. While such a course is open, Ctrl+P
  prints the sheet too, so its internal page can no longer be printed.
- `htmlToText` knows a fixed list of tags (`KNOWN_TAGS`); any other `<...>` prints as text. To see the tags in use, read only:
  `SELECT pkid, CourseId FROM Course WHERE Outline LIKE '%<[a-z]%'`, and the same for the other text columns.
- If 匯出 PDF opens no print dialog: use desktop Chrome or Edge, try Ctrl+P, then check whether a browser policy turns printing
  off. Trying again is safe, as the export writes nothing.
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

## Auth (`AuthController`, `/login`, `/profile`)

Tokens
- Login checks UserId exactly (ordinal: the collation ignores case and `=` trailing spaces), `IsActive = 1` and the SHA-256;
  every failure is the same 401. The HS256 JWT is signed with `appConfig.symmetricSecurityKey` (32+ bytes, else 500),
  read on every login: `sub` = UserId, `name`, `role` = every RoleId (absent if none), 24 h. No issuer or audience.
- Validation reads the same key through `SysConfigSigningKeyManager`, cached 1 minute; a missing key refuses every token.
  Claims keep their JWT names (`MapInboundClaims = false`, `RoleClaimType = "role"`).
- Every controller needs a token; only login is `[AllowAnonymous]`. The AppRole, AppUser, menu group, menu item
  and menu authorization APIs, the token usage query, and the AppRole, AppUser and menu page lookups, need the `Admin` role (403 otherwise); every other API accepts
  any signed-in user.
  `AuthorizationTests` lists both, so a new exception must be added there on purpose. Swagger is public.
- A token outlives deactivation, role changes and renames for its 24 h, but not a password change or reset, nor the user's
  deletion. No rate limit on wrong passwords.
- `PasswordGate` (middleware between authentication and authorization) reads the user's row on every request with a token. The
  token's `pwd_time` claim is the `PasswordUpdatedTime` it was issued for; if that is no longer the stored one, or is missing, the
  answer is 401. So a script that changes `PasswordHash` must set `PasswordUpdatedTime` too, or old tokens keep working.
- Test clients carry a token for helen (Admin); key `test-signing-key-0123456789abcdef`. Set
  `DefaultRequestHeaders.Authorization = null` for anonymous calls, `CmsApiFixture.CreateToken(...)` for others.

Default password
- A user whose `PasswordHash` is that of the current `defaultPassword` must change it first, however they got it (created, reset,
  imported): login answers `mustChangePassword: true` and the token gets a 403 with `code: "password_change_required"` everywhere but
  `POST /api/auth/change-password`, the one action marked `[AllowBeforePasswordChange]` (`AuthorizationTests` lists it).
- There is no flag in the database. After `defaultPassword` is changed, users still on the old default are no longer asked. Without
  a `defaultPassword` nobody is asked; each login logs a warning.
- Angular: `authGuard` sends such a user to `/change-password` (no sidebar, no menu request) from every page, then on to the page they
  asked for. `authInterceptor` does the same for the 403. `PasswordForm` is shared with the profile page.
- A report key is not a JWT, so it keeps working with the default password and after a reset. Managing the key is refused.

Profile and password (the token's `sub`, never the body)
- `PUT /api/auth/profile` `{ userName }`: trimmed, 1–200 characters. The token's `name` stays old until next login.
- `POST /api/auth/change-password`: checks the current password, then `PasswordPolicy` (8+ characters, 3 of A–Z / a–z /
  0–9 / ASCII symbols), that it is not the default password, then the confirmation; each is a 400 keyed by property name (`CurrentPassword`, ...).
  `core/utils/password.util.ts` repeats the rule for the form: change both together. It answers like login, with a
  new token for this session; the user's other sessions end.
- Never answer 401 for a business error: the app treats any 401 as signed out. Inactive users get 404.

Report key (for the Claude Code token usage hook; `docs/adr/0002`)
- `GET / POST / DELETE /api/auth/report-key`, with the JWT's `sub`: status (exists, created, last used), create or
  replace (the key, `cmsrk_…`, returned this once), revoke. Inactive users get 404. Shown on 我的資料 by
  `ReportKey`, which keeps a new key on screen until the page is left.
- `AppUserReportKey` holds one SHA-256 per user. Deleting a user deletes the key; RowAudit names the key's
  `UserId`, never the key or hash. `LastUsedTime` is set, and audited, on the first use each day.
- `ReportKeyAuthenticationHandler` reads `Authorization: ReportKey <key>` only where an endpoint names the scheme;
  unknown key 401 (`WWW-Authenticate: ReportKey`), inactive owner 403. Tests: `ReportKeyFixture` adds a probe endpoint.

Token usage report (`POST /api/token-usages`, report key only; spec `spec/custom/AgentTokenUsage/AgentTokenUsage.spec.md`)
- Stores one `TokenUsageMessage` per message for the key's owner and answers `{ added, skipped }`. A stored `MessageId` is
  skipped, never replaced. No RowAudit (`docs/adr/0003`).
- `TaipeiTime` (fixed UTC+8, from `TimeProvider`) gives the usage date and "today". `CostUsd` uses the latest `ModelPrice`
  on or before that date, else NULL.
- Cache writes have two prices: `CacheWritePerMTok` for those kept 5 minutes (1.25x input) and `CacheWrite1hPerMTok` for
  those kept 1 hour (2x input). `cacheCreationTokens` counts both; `cacheCreation1hTokens`, required, is the 1-hour part of
  it. Rows stored before the split hold 0 there and keep their cost.
- Any fault refuses the whole report: 400 with a Chinese `detail` (`TokenUsageReportRules`; `UnreadableBodyFilter` for a body
  that cannot be read). Each token count is at most 1,000,000,000, so costs and totals cannot overflow.
- Repeated ids are found in SQL, because the column ignores case, width and trailing spaces. An application lock takes one
  report at a time. `CMS` is at compatibility level 100: no `OPENJSON`.

Angular
- `/login` is the only public route; `/change-password` has its own guard, and the rest sit under `authGuard` (token in session storage `auth.profile`, not past
  `exp`). `authInterceptor` adds the Bearer header for `apiUrl` only; a 401 (not from login) signs out.
- A 5xx shows its toast in `authInterceptor`, with the API's `detail`. Pages show other failures with `showApiError`, which skips
  5xx so there is never a second toast; a page's inline load error still shows.
- Login, logout and a 401 clear all of session storage, list filters included.
- The AppUser reset button shows only for the `Admin` role (case-sensitive), read from the token. The sidebar
  is described in Menu below.
- `/` opens the first item in the user's menu (`homeGuard`), or the no-pages notice. The user name in the sidebar links to `/profile`.

## Token usage (`GET /api/token-usages`)

Spec: `spec/custom/AgentTokenUsage/`. Admin only.

- 用量儀表板 (`/token-usages`, `TokenUsageDashboard`) was added after the spec, which left a page out. It is in `MenuPages` as
  Admin only, but `database/menu.sql` gives it no starting item: an Admin opens it by URL, or adds the item in 選單維護.
- The page asks for one date range (the last 30 days at first) and works out everything else in the browser: totals, one bar per
  date, and the shares by user, project and model, in cost or in tokens (total input plus output). It repeats the 366-day limit.
- No chart library: the bars are `div`s. The cost is what the usage would cost at API prices, and the page says so.

- `?dateFrom=&dateTo=` (Taipei dates, both included, both required, at most 366 days; else 400), and optional `userId`,
  `project` and `model`, matched whole but, like the grouping, by the database collation (case ignored).
- Returns the rows of `vTokenUsageDaily`, oldest date first; the grouping and sums live only in the view. `costUsd` covers
  the priced messages and is null when none is priced; `hasUnpricedUsage` marks a cost that is incomplete.

## Token usage hook (`tools/token-report`)

Windows PowerShell 5.1 and Claude Code 2.1.139 or later: the installed hook uses `args`, which that version added, and an older one
may ignore it and report nothing. Each developer runs `powershell -ExecutionPolicy Bypass -File tools\token-report\install.ps1`, and again
after a change to `report.ps1`, which is copied to `%USERPROFILE%\.cms-token-report`. Check what would be sent, without
sending or writing (the sample is made up; without `-TranscriptPath` it reads the sessions of the last 7 days):

```powershell
powershell -ExecutionPolicy Bypass -File tools\token-report\report.ps1 -DryRun -AsOf 2026-12-16T12:00:00Z -TranscriptPath tools\token-report\sample\5a3c1e70-0000-4000-8000-00000000c0de.jsonl
```

- 1-hour cache writes come from `usage.cache_creation.ephemeral_1h_input_tokens`. If that is missing, not a whole number,
  negative or above the cache write total, the hook reports 0 and keeps the message: its cost is then at the lower price.
- Claude Code waits for a `SessionEnd` hook when it closes, so `report.ps1` hands the input to a hidden process of its own and
  returns in about 0.3 s. Those processes run one at a time (the `lock` file).
- Before it waits for the lock, a process saves its ending session as `outbox\<session>.<time>.ending`, with nothing written after the
  hook started: the session may be resumed meanwhile. Without the lock it may only add that file. The next process with the lock makes
  it the session's report (`.json`), unless a later one is there; a report's file time is the time up to which it covers the session.
- The ending session is sent first, then the rest of `outbox\` and every other session changed in the last 7 days. Sessions
  written in the last 10 minutes wait for a later run: they may hold half a message, and the API never replaces one.
- A 400 or 403 moves the report to `failed\`. It is not sent again unless its session goes on; to retry, move the file back to
  `outbox\`. Any other failure, 401 too, keeps it in `outbox\`. `last-run.log` has the API's answers to the last run.
- `TokenUsageReportRules` refuses a whole report over one message, so the script drops or splits what it would refuse: change both together.
- The project is `owner/repo` of `origin`, else the folder name. For a swept session the folder is the last `cwd` in its transcript.
- Compacting a conversation also uses tokens, but its record has no message id, so it is not reported.
- The installer changes only its own entry in `~/.claude/settings.json`, and leaves a `.bak` copy beside it. It refuses a file that is not valid JSON.
- Keep the scripts ASCII. The tests (Pester 3.4) run them as processes with a temporary `USERPROFILE` and a local HTTP stub.

## Menu (`GET /api/menu`, the sidebar)

Spec: `spec/menu/menu.spec.md`.

- Two levels: `MenuGroup` is a heading, `MenuItem` a page. `AppRoleMenuItem` holds the items each role sees; a user gets
  the union of their roles, and `Admin` gets every item by rule, without rows. Groups with no visible item are left out.
- Roles are read from the database, not the token, so a change shows on the next refresh. An inactive user gets 404.
- `MenuPages` (API code) lists every page an item can open. Its `AdminOnly` pages never reach another role, even if assigned.
- A page outside the menu does not open by URL: `authGuard` goes home with a toast. An item covers its sub-pages by whole
  path segments. An Admin opens every page; `/` and `/profile` are open to everyone. This hides pages, it does not protect
  their data: the API does not look at assignments.
- `authGuard` waits for the menu, so after a failed load the page opens once 重試 works. Meanwhile `App` shows the sidebar
  without a page. Home skips an item whose page the running frontend does not have, or the two would redirect forever.
- `MenuService` loads the menu at sign-in and on refresh, and drops it on logout. A failed load keeps the user signed in and
  shows an error with 重試 in the sidebar; there is no built-in menu.
- The menu editor (`/menus`, `系統管理 Admin\選單維護 Menu`) uses `/api/menu-groups` (the full tree, and
  its groups) and `/api/menu-items`, Admin only. Each action saves at once, then reloads the tree and the Admin's own
  sidebar. A group with items cannot be deleted (409).
- An item's page comes from `GET /api/lookups/menu-pages` (`MenuPages`): another page is a 400, one already in the menu a
  409. The API checks only the form of an icon name (`pi-...`); the choice of icons is PrimeNG's `PrimeIcons` list. A new
  item, or one given another group, goes last in its group. Deleting an item deletes its assignments, each audited.
- The items of the two menu pages cannot be deleted or given another page (409, `MenuPages.IsProtected`), and an item
  assigned to roles cannot be given an Admin-only page (409).
- Menu writes lock in the order AppRole, MenuGroup, MenuItem, then write, and menu reads query one table at a time, without
  joins. Keep to both, or they deadlock (a 500); `MenuItemsApiTests` runs reads and writes at the same time.
- The edit dialogs read their record when they open: a save sends every field, so old data would undo others' changes.
- `PUT .../{pkid}/move` `{ "direction": "up" | "down" }` moves a group among the groups, or an item within its group. It gives the existing `DisplayOrder` values out again in the
  new order, and raises equal ones only where the order needs it. Each changed row gets one RowAudit row; at the edge, none.
- 選單權限 Menu Authorization (`/menu-authorizations`): one grid of items by role. `PUT /api/menu-authorizations` takes
  only the changes, `{ add, remove }` lists of `{ roleId, menuItemPkid }`, all or none. 400: adding to `Admin`, adding an
  Admin-only page, adding to a role or item that does not exist, or the same pair in both lists. Adding what exists or
  removing what does not (its role or item may be gone too) is no error. Saves lock the roles, then the items, so overlapping saves wait for each other.
- After a save, failed or not, the page reloads the grid behind the unsaved ticks, and drops only the ticks whose role or
  item is gone.
- `AppRoleMenuItems` (API) is the one place that adds and deletes assignments, with their audit rows. Lock the role or item
  row first.
- `database/menu.sql` creates the tables and the starting menu, and gives the Course and Home items to every role that exists
  then, except `Admin`. Running it again changes nothing. Do not run it on `CMS` until the whole feature is done
  (issue #10): it adds starting items only to an empty menu.
- The sidebar's look (`app.html`, `app.scss`) follows PrimeNG Ultima (https://ultima.primeng.org), not
  `spec/ui-sample-*.png`: white panel, always-open section headings, round edge button that hides the menu.

## RowAudit (every repository write)

- `IRowAuditWriter` writes one row per Insert / Update / Delete, in the change's own transaction: a failed or
  rolled-back change leaves none. Each repository snapshots its table's own columns (a private `AuditRow`, read
  with `AuditSnapshot.ReadAsync`), so ActionDesc follows table column order, not the API model.
- ActionDesc: the first string column for Insert and Delete; the changed column names, comma-separated, for Update.
  An Update that changes no column writes no row. Junction tables (role users, course certifications and job
  categories) are not audited, so changing only those writes nothing. The exception is `AppRoleMenuItem`: one Insert or
  Delete row per assignment, also when its role or item is deleted, with the ActionDesc `User: /courses` (role and page) passed as
  the writer's optional `description`.
- Also audited: AppUser reset password and Auth profile / change password (`AppUser` Update rows, the password
  hash named but never written), and FeaturedPromoItem slot moves (one Update row per row moved, so a swap writes two).
- PrimaryKeyValues is the key as a string; RowAudit's own `pkid` is IDENTITY.
- UserName is the token's `name`, which stays old after a profile rename until the next login; `system` without a
  signed-in user. ActionDesc is `varchar(1000)` in CP950, so long Chinese text is trimmed to fit its bytes.
- Viewing: `GET /api/row-audits?tableName=Course&pkid=123` returns DateTime, UserName, ActionType and ActionDesc,
  newest first (ties by RowAudit.pkid); unknown tables give an empty list. `RowAuditBadge` (`core/components/`) sits
  in the page header of every detail and edit form, and in the FeaturedPromoItem inline form and the menu group and item dialogs when editing: it shows
  the latest row and opens a `p-dialog` with the full history, reloaded on open. Any signed-in user can read any
  table's history, including AppRole and AppUser, whose own APIs are Admin-only. RowAudit has no index on TableName / PrimaryKeyValues.
