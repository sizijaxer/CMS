# Build Spec for AppUser
- database schema: `.\database\auth.sql` (`admin.sql` defines the same `AppUser`, `AppUserRole` and `SysConfig`; the test database is built from `admin.sql`)

## Summary

`AppUser` (使用者) is a CMS login account. A user has a string `UserId` (the key used in URLs and by `AppUserRole`), a display name, an active flag and any number of roles. This feature is the counterpart of AppRole: AppRole edits a role's users, AppUser edits a user's roles.

| Item | Detail |
|------|--------|
| Primary Key | `UserId` nvarchar(200) (string). `pkid` is an IDENTITY column, not the key |
| Foreign Keys | N/A |
| Required Fields | `UserId`, `UserName`, `IsActive` |
| N-N Relationships | `AppUserRole` → `AppRole` (`RoleIds: List<string>`) |
| Primary-Foreign Links | `AppUserRole` → role detail page `/app-roles/{roleId}` |
| Query Filters | keyword (UserId, UserName), 啟用狀態, 角色 |
| Default Sort | `UserId ASC` |

---

## PasswordHash rules (backend only)

`PasswordHash` is `nvarchar(800) NOT NULL`. It is **never** exposed or accepted by the API:

- Not in `AppUser`, `AppUserRequest`, any query, any lookup, or any Angular model. No SELECT in the repositories names the column.
- **Create**: read `SysConfig.configValue` where `configKey = 'appConfig'`. The value is a JSON object; take its `defaultPassword` string, hash it with SHA-256 and store the hash. `PasswordUpdatedTime` is set to the creation time.
- **Update**: `PasswordHash` and `PasswordUpdatedTime` are not touched.
- **Reset password**: `POST /api/app-users/{id}/reset-password` (no body) writes the hash of the current default password again and sets `PasswordUpdatedTime`. It is the only way to change the hash after creation. There is no button for it in the UI.
- The default password is never logged, returned or put in an error message.

Hash format: SHA-256 of the UTF-8 bytes of the password, stored as 64 lowercase hex characters. No salt (as specified). See open question 1.

If the config row is missing, is not valid JSON, or has no non-empty `defaultPassword` string, create and reset fail with 500 and the `detail` 系統設定 appConfig 缺少預設密碼，無法建立使用者 (or …重設密碼). Nothing is saved.

---

## Localization

### Chinese Table Name

- AppUser: 使用者
- Description: 可登入 CMS 的使用者帳號與其角色

### Chinese Column Names

- pkid: 主代碼
- UserId: 使用者帳號
- UserName: 使用者名稱
- IsActive: 啟用
- PasswordHash: (not shown)
- PasswordUpdatedTime: 密碼更新時間
- Roles (AppUserRole): 角色

---

## Required Fields

Required (NOT NULL):
- `UserId`: not blank, at most 200 characters, no `/`, not `.` or `..` (same rule as `RoleId`, because it is a URL segment)
- `UserName`: not blank, at most 200 characters
- `IsActive`: defaults to true in the form
- `PasswordHash`: set by the API, see above

Optional:
- `PasswordUpdatedTime` (nullable): read-only; set by the API
- Roles: zero or more

`UserId` cannot be changed after creation (`AppUserRole` refers to it). Text fields are trimmed before saving.

---

## Foreign Keys

N/A

## Foreign-Primary Links

N/A

---

## Primary-Foreign Links

| Child table | FK column | Label | Link target |
|-------------|-----------|-------|-------------|
| `AppUserRole` | `RoleId` → `AppRole` | 角色 | `/app-roles/{roleId}` (each role on the detail page links to the role) |

`AppUserRole.UserId → AppUser.UserId` is NO ACTION. A user that still has roles cannot be deleted (409); remove the roles in the edit form first. This is the same rule AppRole follows.

---

## N-N Relationships

| Junction | This side | Other side | Request field |
|----------|-----------|------------|---------------|
| `AppUserRole` | `UserId` | `AppRole.RoleId` | `RoleIds: List<string>` |

Update deletes the user's `AppUserRole` rows and re-inserts the selected ones in one transaction; duplicates are removed (case-insensitive). An unknown role gives 400 (foreign key violation) and nothing is saved.

---

## Query Filters

- **keyword**: string. LIKE on `UserId`, `UserName`, built with `SqlHelper.ToLikePattern`
- **isActive**: bool?, a 3-state select (全部 / 啟用 / 停用)
- **roleId**: string?, a `p-select` filled from `GET /api/lookups/app-roles`; keeps users that have the role

---

## Lookup Endpoints Required

| Route | Status | Returns |
|-------|--------|---------|
| `GET /api/lookups/app-users` | Exists | `userId`, `userName`, `isActive`. No change; never includes the hash |
| `GET /api/lookups/app-roles` | Exists | used by the form and the list filter |

---

## API Endpoints

| Method | Route | Success | Errors |
|--------|-------|---------|--------|
| `GET` | `/api/app-users` | 200 | |
| `POST` | `/api/app-users/query` | 200 | |
| `GET` | `/api/app-users/{id}` | 200 | 404 |
| `POST` | `/api/app-users` | 201 | 400 invalid or unknown role, 409 duplicate `UserId`, 500 no default password |
| `PUT` | `/api/app-users` (UserId in body) | 204 | 400 invalid or unknown role, 404 |
| `DELETE` | `/api/app-users/{id}` | 204 | 404, 409 still has roles |
| `POST` | `/api/app-users/{id}/reset-password` | 204 | 404, 500 no default password |

Error `detail` texts:
- 404: 找不到使用者「{id}」
- 409 on create: 使用者帳號「{id}」已存在
- 409 on delete: 使用者「{id}」仍有角色，無法刪除
- 400 unknown role: 所選的角色不存在

Authentication is not implemented in this project, so the endpoints are open.

---

## Backend Notes

### Models

```csharp
public class AppUser
{
    public int Pkid { get; set; }
    public string UserId { get; set; } = "";
    public string UserName { get; set; } = "";
    public bool IsActive { get; set; }
    public DateTime? PasswordUpdatedTime { get; set; }

    /// <summary>Assigned roles, ordered by role name. Filled on list and get.</summary>
    public List<AppRoleLookup> Roles { get; set; } = [];
}

public class AppUserRequest   // no PasswordHash
{
    [Required(ErrorMessage = "使用者帳號為必填")]
    [StringLength(200, ErrorMessage = "使用者帳號不可超過 200 字")]
    [RegularExpression(@"^(?!\s*\.{1,2}\s*$)[^/]+$", ErrorMessage = "使用者帳號不可包含 /，也不可為 . 或 ..")]
    public string UserId { get; set; } = "";

    [Required(ErrorMessage = "使用者名稱為必填")]
    [StringLength(200, ErrorMessage = "使用者名稱不可超過 200 字")]
    public string UserName { get; set; } = "";

    [Required(ErrorMessage = "啟用狀態為必填")]
    public bool? IsActive { get; set; }

    public List<string> RoleIds { get; set; } = [];
}

public class AppUserQuery
{
    public string? Keyword { get; set; }
    public bool? IsActive { get; set; }
    public string? RoleId { get; set; }
}
```

New service `Services/DefaultPasswordProvider` (registered in `Program.cs`): reads `SysConfig`, parses the JSON, returns the SHA-256 hex of `defaultPassword`; throws `DefaultPasswordNotConfiguredException` when it is missing or unusable. The controller maps that exception to the 500 ProblemDetails.

### SQL

```sql
-- SELECT (PasswordHash is never listed)
SELECT u.pkid, u.UserId, u.UserName, u.IsActive, u.PasswordUpdatedTime
FROM AppUser u
WHERE (@Keyword IS NULL OR u.UserId LIKE @Keyword OR u.UserName LIKE @Keyword)
  AND (@IsActive IS NULL OR u.IsActive = @IsActive)
  AND (@RoleId IS NULL OR EXISTS (SELECT 1 FROM AppUserRole ur WHERE ur.UserId = u.UserId AND ur.RoleId = @RoleId))
ORDER BY u.UserId

-- Roles of the listed users, one extra query on the same connection
SELECT ur.UserId, r.RoleId, r.RoleName
FROM AppUserRole ur JOIN AppRole r ON r.RoleId = ur.RoleId
ORDER BY r.RoleName, r.RoleId

-- INSERT (hash computed in C#)
INSERT INTO AppUser (UserId, UserName, IsActive, PasswordHash, PasswordUpdatedTime)
VALUES (@UserId, @UserName, @IsActive, @PasswordHash, GETDATE())

-- UPDATE (no password columns)
UPDATE AppUser SET UserName = @UserName, IsActive = @IsActive WHERE UserId = @UserId

-- N-N
DELETE FROM AppUserRole WHERE UserId = @UserId
INSERT INTO AppUserRole (UserId, RoleId) VALUES (@UserId, @RoleId)

-- RESET
UPDATE AppUser SET PasswordHash = @PasswordHash, PasswordUpdatedTime = GETDATE() WHERE UserId = @UserId

-- DELETE
DELETE FROM AppUser WHERE UserId = @id
```

### RowAudit

Not written, as for the other features: the project has no authentication to supply `RowAudit.UserName`.

---

## Frontend Notes

### Routes

| Path | Title | Component |
|------|-------|-----------|
| `/app-users` | 使用者 AppUser | `AppUserList` |
| `/app-users/new` | 新增使用者 | `AppUserForm` |
| `/app-users/:id` | 檢視使用者 | `AppUserDetail` |
| `/app-users/:id/edit` | 編輯使用者 | `AppUserForm` |

### Model (no password field anywhere)

```ts
export interface AppUser {
  pkid: number;
  userId: string;
  userName: string;
  isActive: boolean;
  passwordUpdatedTime: string | null;
  roles: AppRoleLookup[];
}

export interface AppUserRequest {
  userId: string;
  userName: string;
  isActive: boolean;
  roleIds: string[];
}

export interface AppUserQuery {
  keyword: string | null;
  isActive: boolean | null;
  roleId: string | null;
}
```

### List

- Columns: 主代碼, 使用者帳號, 使用者名稱, 啟用, 角色 (tags), 密碼更新時間, 操作 (檢視, 編輯, 刪除). All but 角色 and 操作 are sortable.
- Default sort 使用者帳號 ascending, 20 rows per page.
- Filter drawer: 關鍵字, 啟用狀態, 角色.
- Delete confirmation, through the `#message` template: 確定要刪除使用者 **{userId}**「{userName}」？

### Session Storage Keys

| Key | Contents |
|-----|----------|
| `app-user-list-filters` | Last query filter values |
| `app-user-list-sort` | `{ sortField, sortOrder }` |
| `app-user-list-page` | `{ first, rows }` |

### Detail

Cards: 基本資料 (帳號, 名稱, 啟用, 密碼更新時間) and 角色 (each role links to `/app-roles/{roleId}`). 返回 and 編輯 buttons. The password is not mentioned.

### Form

| Field | Control | Rules |
|-------|---------|-------|
| 使用者帳號 | `pInputText`; disabled when editing | Required, not blank, at most 200, no `/`, not `.`/`..` |
| 使用者名稱 | `pInputText` | Required, not blank, at most 200 |
| 啟用 | `p-checkbox` (binary), default checked | |
| 角色 | `p-multiselect` from the app-roles lookup, `[maxSelectedLabels]="9999"` | Optional |

There is no password field. When adding, a note under the form says the password is set to the system default. After saving, the page goes to the user's detail page.

### Sidebar

Existing group `系統管理 Admin`: label `使用者 AppUser`, icon `pi pi-users`, link `/app-users`, after `角色 AppRole`.

---

## Tests

Backend (xUnit integration tests through `CmsApiFixture`). The fixture seeds `SysConfig` with `appConfig = {"defaultPassword":"Test@1234"}`, and `ResetDataAsync` clears and reseeds it.

`AppUsersApiTests`: list order and roles, keyword per column, wildcards as literals, `isActive` and `roleId` filters, get, 404, **the JSON never contains `passwordHash`** (list, get, create), create (hash in the database equals the SHA-256 hex of the configured password, `PasswordUpdatedTime` set, roles saved, trimmed), create 409, validation 400 per field, unknown role 400 with nothing saved, update (name, active and roles change; **hash and `PasswordUpdatedTime` unchanged**), update 404, `UserId` not changeable, delete, delete 409 with roles, reset password (hash restored, time set, 404), config missing / invalid JSON / no `defaultPassword` → 500 and no row saved, the default password changed in `SysConfig` is picked up by the next create.

Frontend (Karma + Jasmine): service spec (including that the request type has no password), list, detail and form component specs (rendering, filters, session storage, delete, required fields, `UserId` disabled when editing, no password control, navigation). `app.spec.ts` checks the new menu item.

---

## Files

| File | Change |
|------|--------|
| `src/CMS.API/Models/AppUser.cs`, `AppUserRequest.cs`, `AppUserQuery.cs` | New |
| `src/CMS.API/Services/DefaultPasswordProvider.cs` | New (reads `SysConfig`, hashes) |
| `src/CMS.API/Repositories/IAppUserRepository.cs`, `AppUserRepository.cs` | New |
| `src/CMS.API/Controllers/AppUsersController.cs` | New |
| `src/CMS.API/Program.cs` | Register the repository and the provider |
| `src/CMS.API.Tests/AppUsersApiTests.cs` | New |
| `src/CMS.API.Tests/CmsApiFixture.cs` | Seed and reset `SysConfig` |
| `src/CMS.NG/src/app/core/models/app-user.ts` | New |
| `src/CMS.NG/src/app/core/services/app-user.service.ts`, `.spec.ts` | New |
| `src/CMS.NG/src/app/features/app-users/app-user-{list,detail,form}/` | New (`.ts`, `.html`, `.scss`, `.spec.ts`) |
| `src/CMS.NG/src/app/app.routes.ts`, `app.ts`, `app.spec.ts` | Add routes, menu item, test |
| `docs/setup-notes.md` | New "AppUser" section |

---

## Open questions

1. **Hash format.** Hex lowercase of the UTF-8 bytes is assumed. If existing rows or a future login use base64, uppercase hex or a salt, say so before building. (Default: lowercase hex, unsalted.)
2. **Reset-password endpoint.** Built as a backend-only endpoint, since the rule mentions one. Skip it if you only meant "no other code path changes the hash". (Default: build it.)
3. **Delete with roles.** Refused with 409, following the schema and AppRole. Alternatively delete could remove the user's role rows first. (Default: refuse.)
4. **Role links.** AppRole's detail page lists its users as plain text. Linking them to `/app-users/{id}` would be a small change to that page. (Default: not changed.)
