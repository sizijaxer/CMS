# Build Spec for PublishStatus
- database schema: `.\database\admin.sql`

## Summary

`PublishStatus` is a small code table holding the publishing states (草稿, 上架中, 已下架) that `Course` and `Promotion2` refer to. Besides a description, each state carries three flags that tell the system what the state means.

| Item | Detail |
|------|--------|
| Primary Key | `pkid` **tinyint, not IDENTITY**: the user enters it (0–255) |
| Foreign Keys | N/A |
| Required Fields | `pkid`, `Description`, `IsDraft`, `IsPublished`, `IsDiscontinued` |
| N-N Relationships | N/A |
| Primary-Foreign Links | `Course`, `Promotion2` (pages not built yet, so no links for now) |
| Query Filters | keyword (Description), IsDraft, IsPublished, IsDiscontinued |
| Default Sort | `pkid ASC` |

Existing rows in the CMS database:

| pkid | Description | IsDraft | IsPublished | IsDiscontinued |
|------|-------------|---------|-------------|----------------|
| 1 | 草稿 | 1 | 0 | 0 |
| 2 | 上架中 | 0 | 1 | 0 |
| 3 | 已下架 | 0 | 0 | 1 |

---

## Localization

### Chinese Table Name

- PublishStatus: 發布狀態
- Description: 課程與促銷活動的發布狀態代碼

### Chinese Column Names

- pkid: 主代碼
- Description: 狀態說明
- IsDraft: 草稿
- IsPublished: 已發布
- IsDiscontinued: 已下架

---

## Required Fields

Required (NOT NULL):
- `pkid`: whole number 0–255, unique, cannot be changed after creation
- `Description`: not blank, at most 50 characters
- `IsDraft`, `IsPublished`, `IsDiscontinued`: the form defaults to false; the API answers 400 when one is missing

Optional (nullable): none.

The schema does not require exactly one flag to be set, although all existing rows have exactly one. Neither the form nor the API enforces it.

---

## Foreign Keys

N/A

## Foreign-Primary Links

N/A

---

## Primary-Foreign Links

| Child table | FK column | Label | Link target |
|-------------|-----------|-------|-------------|
| `Course` | `PublishStatus_pkid` | 對應課程 | `/courses?publishStatusPkid={pkid}` |
| `Promotion2` | `PublishStatus_pkid` | 對應促銷活動 | `/promotion2s?publishStatusPkid={pkid}` |

Neither page exists yet, and unknown routes redirect to `/app-roles`. Add each link when its child feature is built.

Both foreign keys are NO ACTION, so a status in use cannot be deleted (409).

---

## N-N Relationships

N/A

---

## Query Filters

- **keyword**: string. LIKE on `Description`, built with `SqlHelper.ToLikePattern`
- **isDraft**, **isPublished**, **isDiscontinued**: bool?. Exact match; null = no filter

Filters are combined with AND.

---

## Lookup Endpoints Required

This feature needs none itself. It adds one for the future Course and Promotion2 forms:

| Route | Status | Returns |
|-------|--------|---------|
| `GET /api/lookups/publish-statuses` | New | `pkid`, `description`, ordered by `pkid ASC` |

---

## API Endpoints

| Method | Route | Success | Errors |
|--------|-------|---------|--------|
| `GET` | `/api/publish-statuses` | 200 | |
| `POST` | `/api/publish-statuses/query` | 200 | |
| `GET` | `/api/publish-statuses/{id:int}` | 200 | 404 |
| `POST` | `/api/publish-statuses` | 201 | 400 invalid, 409 duplicate `pkid` |
| `PUT` | `/api/publish-statuses` (pkid in body) | 204 | 400 invalid, 404 |
| `DELETE` | `/api/publish-statuses/{id:int}` | 204 | 404, 409 in use |

Error `detail` texts:
- 404: 找不到發布狀態「{id}」
- 409 on create: 主代碼「{pkid}」已存在
- 409 on delete: 發布狀態「{id}」仍被課程或促銷活動使用，無法刪除

Authentication is not implemented in this project, so the endpoints are open like the AppRole ones.

---

## Backend Notes

### Models

```csharp
public class PublishStatus
{
    public byte Pkid { get; set; }
    public string Description { get; set; } = "";
    public bool IsDraft { get; set; }
    public bool IsPublished { get; set; }
    public bool IsDiscontinued { get; set; }
}

public class PublishStatusRequest
{
    // int rather than byte, so an out-of-range value gets the Chinese message instead of a JSON error.
    [Required(ErrorMessage = "主代碼為必填")]
    [Range(0, 255, ErrorMessage = "主代碼必須介於 0 到 255")]
    public int? Pkid { get; set; }

    [Required(ErrorMessage = "狀態說明為必填")]
    [StringLength(50, ErrorMessage = "狀態說明不可超過 50 字")]
    public string Description { get; set; } = "";

    [Required(ErrorMessage = "草稿為必填")]
    public bool? IsDraft { get; set; }

    [Required(ErrorMessage = "已發布為必填")]
    public bool? IsPublished { get; set; }

    [Required(ErrorMessage = "已下架為必填")]
    public bool? IsDiscontinued { get; set; }
}

public class PublishStatusQuery
{
    public string? Keyword { get; set; }
    public bool? IsDraft { get; set; }
    public bool? IsPublished { get; set; }
    public bool? IsDiscontinued { get; set; }
}

// In Lookups.cs
public class PublishStatusLookup
{
    public byte Pkid { get; set; }
    public string Description { get; set; } = "";
}
```

### SQL

```sql
-- SELECT
SELECT pkid, Description, IsDraft, IsPublished, IsDiscontinued
FROM PublishStatus
WHERE (@Keyword IS NULL OR Description LIKE @Keyword)
  AND (@IsDraft IS NULL OR IsDraft = @IsDraft)
  AND (@IsPublished IS NULL OR IsPublished = @IsPublished)
  AND (@IsDiscontinued IS NULL OR IsDiscontinued = @IsDiscontinued)
ORDER BY pkid

-- INSERT: pkid is written explicitly, no SCOPE_IDENTITY()
INSERT INTO PublishStatus (pkid, Description, IsDraft, IsPublished, IsDiscontinued)
VALUES (@Pkid, @Description, @IsDraft, @IsPublished, @IsDiscontinued)

-- UPDATE
UPDATE PublishStatus
SET Description = @Description, IsDraft = @IsDraft,
    IsPublished = @IsPublished, IsDiscontinued = @IsDiscontinued
WHERE pkid = @Pkid

-- DELETE
DELETE FROM PublishStatus WHERE pkid = @id
```

`Description` is trimmed before saving.

### RowAudit

Written by the repository on insert, update and delete: see "RowAudit" in `docs/feature-notes.md`.

---

## Frontend Notes

### Routes

| Path | Title | Component |
|------|-------|-----------|
| `/publish-statuses` | 發布狀態 PublishStatus | `PublishStatusList` |
| `/publish-statuses/new` | 新增發布狀態 | `PublishStatusForm` |
| `/publish-statuses/:id` | 檢視發布狀態 | `PublishStatusDetail` |
| `/publish-statuses/:id/edit` | 編輯發布狀態 | `PublishStatusForm` |

### Model

```ts
export interface PublishStatus {
  pkid: number;
  description: string;
  isDraft: boolean;
  isPublished: boolean;
  isDiscontinued: boolean;
}

export type PublishStatusRequest = PublishStatus;

export interface PublishStatusQuery {
  keyword: string | null;
  isDraft: boolean | null;
  isPublished: boolean | null;
  isDiscontinued: boolean | null;
}

export interface PublishStatusLookup {
  pkid: number;
  description: string;
}
```

### List

- Columns: 主代碼, 狀態說明, 草稿, 已發布, 已下架, 操作 (檢視, 編輯, 刪除). All but 操作 are sortable. Flags show as 是 / 否.
- Default sort `pkid` ascending, 20 rows per page.
- Filter drawer: 關鍵字 (text), then one `p-select` per flag with 是 / 否 and a clear button (`appendTo="body"`).
- Delete confirmation, through the `#message` template: 確定要刪除主代碼 **{pkid}**「{description}」？

### Session Storage Keys

| Key | Contents |
|-----|----------|
| `publish-status-list-filters` | Last query filter values |
| `publish-status-list-sort` | `{ sortField, sortOrder }` |
| `publish-status-list-page` | `{ first, rows }` |

### Detail

One card listing all five fields, with 返回 and 編輯 buttons.

### Form

| Field | Control | Rules |
|-------|---------|-------|
| 主代碼 | `p-inputNumber`, 0–255, no grouping | Required; empty when adding, disabled when editing |
| 狀態說明 | `pInputText` | Required, not blank, at most 50 characters |
| 草稿, 已發布, 已下架 | `p-checkbox` (binary) | Default unchecked |

There are no lookups to load and no sub-panels. The page uses the shared `.page-header` and `.card` layout, as AppRole does.

### Sidebar

Existing group `系統管理 Admin`, after 角色 AppRole: label `發布狀態 PublishStatus`, icon `pi pi-flag`, link `/publish-statuses`.

---

## Tests

Backend tests follow the existing project style: xUnit integration tests through `CmsApiFixture` against a throwaway database, not mocked repositories. This also covers the SQL and the foreign key errors. No Moq dependency is added.

- The fixture loads `admin.sql` instead of `auth.sql`. It has the same tables plus `PublishStatus` and `RowAudit`. `course.sql` cannot be used: it defines `Course.OtherInfo` twice, so it fails on an empty database. The test for deleting a status in use creates its own small referencing table.
- `PublishStatusesApiTests`: list order, each filter, wildcards as literals, get, 404, create, trimming, duplicate 409, validation 400 per field, update, update 404, delete, delete in use 409, lookup.

Frontend (Karma + Jasmine): service spec (URL and verb of each method, lookup) and list, detail and form component specs (rendering, filters, session storage, delete, required fields, locked key). `app.spec.ts` gets a check for the new menu entry.

---

## Files

| File | Change |
|------|--------|
| `src/CMS.API/Models/PublishStatus.cs`, `PublishStatusRequest.cs`, `PublishStatusQuery.cs` | New |
| `src/CMS.API/Models/Lookups.cs` | Add `PublishStatusLookup` |
| `src/CMS.API/Repositories/IPublishStatusRepository.cs`, `PublishStatusRepository.cs` | New |
| `src/CMS.API/Repositories/LookupRepository.cs` | Add `GetPublishStatusesAsync` |
| `src/CMS.API/Controllers/PublishStatusesController.cs` | New |
| `src/CMS.API/Controllers/LookupsController.cs` | Add `publish-statuses` |
| `src/CMS.API/Program.cs` | Register the repository |
| `src/CMS.API.Tests/PublishStatusesApiTests.cs` | New |
| `src/CMS.API.Tests/CmsApiFixture.cs`, `CMS.API.Tests.csproj` | Load `admin.sql` instead of `auth.sql` |
| `src/CMS.NG/src/app/core/models/publish-status.ts` | New |
| `src/CMS.NG/src/app/core/services/publish-status.service.ts`, `.spec.ts` | New |
| `src/CMS.NG/src/app/core/services/lookup.service.ts` | Add `getPublishStatuses` |
| `src/CMS.NG/src/app/features/publish-statuses/publish-status-{list,detail,form}/` | New (`.ts`, `.html`, `.scss`, `.spec.ts`) |
| `src/CMS.NG/src/app/app.routes.ts`, `app.ts`, `app.spec.ts` | Add routes, menu entry, test |
