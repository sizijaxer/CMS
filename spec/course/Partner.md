# Build Spec for Partner
- database schema: `.\database\course.sql`

## Summary

`Partner` (合作廠商) groups courses by vendor or course series, such as Fortinet, CompTIA or 恆逸Office商業應用. Each partner has a few display names, a short `AppKey`, an image file name and a display order. Courses, certifications, partner course groups and promotions refer to it.

| Item | Detail |
|------|--------|
| Primary Key | `pkid` smallint IDENTITY |
| Foreign Keys | N/A |
| Required Fields | `Name`, `AppKey`, `NameOnPartnerMenu`, `NameOnCourseDetailPage`, `DisplayOrder` |
| N-N Relationships | N/A |
| Primary-Foreign Links | `Course`, `Certification`, `PartnerCourseGroup`, `Promotion2` (pages not built yet, so no links for now) |
| Query Filters | keyword (Name, AppKey, NameOnPartnerMenu, NameOnCourseDetailPage, ImageFilename) |
| Default Sort | `DisplayOrder ASC, pkid ASC` |

The CMS database has 66 partners. `DisplayOrder` has many ties (36 distinct values), hence the `pkid` tie-breaker. Every `AppKey` is currently distinct, but the schema does not require it.

---

## Localization

### Chinese Table Name

- Partner: 合作廠商
- Description: 課程的合作廠商與課程系列

### Chinese Column Names

- pkid: 主代碼
- Name: 廠商名稱
- AppKey: 關鍵字
- NameOnPartnerMenu: 選單顯示名稱
- NameOnCourseDetailPage: 課程頁顯示名稱
- DisplayOrder: 顯示順序
- ImageFilename: 圖片檔名

---

## Required Fields

Required (NOT NULL):
- `Name`: not blank, at most 50 characters
- `AppKey`: not blank, at most 10 **bytes** (see below)
- `NameOnPartnerMenu`: not blank, at most 200 characters
- `NameOnCourseDetailPage`: not blank, at most 50 characters
- `DisplayOrder`: whole number; defaults to 0 in the form

Optional (nullable):
- `ImageFilename`: at most 50 **bytes**; blank is saved as NULL

### varchar columns

`AppKey` and `ImageFilename` are `varchar`, not `nvarchar`, with the database collation `Chinese_Taiwan_Stroke_CI_AS` (code page 950). So:
- The limit counts bytes: an ASCII character is 1 byte, a Chinese character 2. `轉職培訓`, an existing `AppKey`, is 8 of the 10 bytes.
- A character outside code page 950 (such as an emoji or many simplified Chinese characters) would be saved as `?`.

The API checks both by encoding the value with code page 950 and rejecting it with a 400 if it does not fit or does not convert. The form estimates the byte count (1 for ASCII, 2 for anything else) so most mistakes are caught before saving.

Text fields are trimmed before saving. Two existing partners have padded names (` AI課程`, `CISA/CISM `), which are trimmed the next time each is saved.

---

## Foreign Keys

N/A

## Foreign-Primary Links

N/A

---

## Primary-Foreign Links

| Child table | FK column | Label | Link target |
|-------------|-----------|-------|-------------|
| `Course` | `Partner_pkid` | 對應課程 | `/courses?partnerPkid={pkid}` |
| `Certification` | `Partner_pkid` | 對應認證 | `/certifications?partnerPkid={pkid}` |
| `PartnerCourseGroup` | `Partner_pkid` | 對應課程群組 | `/partner-course-groups?partnerPkid={pkid}` |
| `Promotion2` | `RelatedPartner_pkid` | 對應促銷活動 | `/promotion2s?partnerPkid={pkid}` |

None of these pages exists yet. Add each link when its child feature is built.

All four foreign keys are NO ACTION, so a partner still in use cannot be deleted (409). In the CMS database, 7 of the 66 partners are unused.

`Seminar.Partner_pkid` (in `promotion.sql`) also holds partner keys, in 364 rows, but it has no foreign key constraint. Deleting a partner does not check it. See the open question at the end.

---

## N-N Relationships

N/A. `PartnerCourseGroup` has its own key, display order and description, so it is a child entity rather than a junction table.

---

## Query Filters

- **keyword**: string. LIKE on `Name`, `AppKey`, `NameOnPartnerMenu`, `NameOnCourseDetailPage`, `ImageFilename`, built with `SqlHelper.ToLikePattern`

---

## Lookup Endpoints Required

Added for the future Course, Certification and Promotion2 forms:

| Route | Status | Returns |
|-------|--------|---------|
| `GET /api/lookups/partners` | New | `pkid`, `name`, ordered by `DisplayOrder, pkid` |

---

## API Endpoints

| Method | Route | Success | Errors |
|--------|-------|---------|--------|
| `GET` | `/api/partners` | 200 | |
| `POST` | `/api/partners/query` | 200 | |
| `GET` | `/api/partners/{id:int}` | 200 | 404 |
| `POST` | `/api/partners` | 201, with the new `pkid` | 400 invalid |
| `PUT` | `/api/partners` (pkid in body) | 204 | 400 invalid, 404 |
| `DELETE` | `/api/partners/{id:int}` | 204 | 404, 409 in use |

Error `detail` texts:
- 404: 找不到合作廠商「{id}」
- 409 on delete: 合作廠商「{name}」仍被課程、認證、課程群組或促銷活動使用，無法刪除

Authentication is not implemented in this project, so the endpoints are open.

---

## Backend Notes

### Models

```csharp
public class Partner
{
    public short Pkid { get; set; }
    public string Name { get; set; } = "";
    public string AppKey { get; set; } = "";
    public string NameOnPartnerMenu { get; set; } = "";
    public string NameOnCourseDetailPage { get; set; } = "";
    public int DisplayOrder { get; set; }
    public string? ImageFilename { get; set; }
}

public class PartnerRequest
{
    /// <summary>Ignored on create; identifies the partner on update.</summary>
    public short Pkid { get; set; }

    [Required(ErrorMessage = "廠商名稱為必填")]
    [StringLength(50, ErrorMessage = "廠商名稱不可超過 50 字")]
    public string Name { get; set; } = "";

    [Required(ErrorMessage = "關鍵字為必填")]
    [VarcharLength(10, ErrorMessage = "關鍵字不可超過 10 位元組（中文字算 2 位元組），且只能使用繁體中文與英數字元")]
    public string AppKey { get; set; } = "";

    [Required(ErrorMessage = "選單顯示名稱為必填")]
    [StringLength(200, ErrorMessage = "選單顯示名稱不可超過 200 字")]
    public string NameOnPartnerMenu { get; set; } = "";

    [Required(ErrorMessage = "課程頁顯示名稱為必填")]
    [StringLength(50, ErrorMessage = "課程頁顯示名稱不可超過 50 字")]
    public string NameOnCourseDetailPage { get; set; } = "";

    [Required(ErrorMessage = "顯示順序為必填")]
    public int? DisplayOrder { get; set; }

    [VarcharLength(50, ErrorMessage = "圖片檔名不可超過 50 位元組（中文字算 2 位元組），且只能使用繁體中文與英數字元")]
    public string? ImageFilename { get; set; }
}

public class PartnerQuery
{
    public string? Keyword { get; set; }
}

// In Lookups.cs
public class PartnerLookup
{
    public short Pkid { get; set; }
    public string Name { get; set; } = "";
}
```

`VarcharLength` is a new validation attribute in `Data/`: it encodes the trimmed value with code page 950 (`CodePagesEncodingProvider`, exception fallback) and fails if the encoding throws or exceeds the limit.

### SQL

```sql
-- SELECT
SELECT pkid, Name, AppKey, NameOnPartnerMenu, NameOnCourseDetailPage, DisplayOrder, ImageFilename
FROM Partner
WHERE (@Keyword IS NULL OR Name LIKE @Keyword OR AppKey LIKE @Keyword
       OR NameOnPartnerMenu LIKE @Keyword OR NameOnCourseDetailPage LIKE @Keyword
       OR ImageFilename LIKE @Keyword)
ORDER BY DisplayOrder, pkid

-- INSERT
INSERT INTO Partner (Name, AppKey, NameOnPartnerMenu, NameOnCourseDetailPage, DisplayOrder, ImageFilename)
VALUES (@Name, @AppKey, @NameOnPartnerMenu, @NameOnCourseDetailPage, @DisplayOrder, @ImageFilename);
SELECT CAST(SCOPE_IDENTITY() AS smallint);

-- UPDATE
UPDATE Partner
SET Name = @Name, AppKey = @AppKey, NameOnPartnerMenu = @NameOnPartnerMenu,
    NameOnCourseDetailPage = @NameOnCourseDetailPage, DisplayOrder = @DisplayOrder,
    ImageFilename = @ImageFilename
WHERE pkid = @Pkid

-- DELETE
DELETE FROM Partner WHERE pkid = @id
```

`AppKey` and `ImageFilename` are passed as `DbType.AnsiString`, matching the `varchar` columns.

### RowAudit

Not written, as for AppRole and PublishStatus: the project has no authentication to supply `RowAudit.UserName`.

---

## Frontend Notes

### Routes

| Path | Title | Component |
|------|-------|-----------|
| `/partners` | 合作廠商 Partner | `PartnerList` |
| `/partners/new` | 新增合作廠商 | `PartnerForm` |
| `/partners/:id` | 檢視合作廠商 | `PartnerDetail` |
| `/partners/:id/edit` | 編輯合作廠商 | `PartnerForm` |

### Model

```ts
export interface Partner {
  pkid: number;
  name: string;
  appKey: string;
  nameOnPartnerMenu: string;
  nameOnCourseDetailPage: string;
  displayOrder: number;
  imageFilename: string | null;
}

export type PartnerRequest = Partner; // pkid ignored on create

export interface PartnerQuery {
  keyword: string | null;
}

export interface PartnerLookup {
  pkid: number;
  name: string;
}
```

### List

- Columns: 主代碼, 廠商名稱, 關鍵字, 選單顯示名稱, 課程頁顯示名稱, 顯示順序, 圖片檔名, 操作 (檢視, 編輯, 刪除). All but 操作 are sortable.
- Default sort 顯示順序 ascending, 20 rows per page.
- Filter drawer: 關鍵字 only.
- Delete confirmation, through the `#message` template: 確定要刪除主代碼 **{pkid}**「{name}」？

### Session Storage Keys

| Key | Contents |
|-----|----------|
| `partner-list-filters` | Last query filter values |
| `partner-list-sort` | `{ sortField, sortOrder }` |
| `partner-list-page` | `{ first, rows }` |

### Detail

One card listing all seven fields, with 返回 and 編輯 buttons. The image file name is shown as text: the site that serves the images is not part of this project.

### Form

| Field | Control | Rules |
|-------|---------|-------|
| 主代碼 | Shown read-only when editing; not shown when adding | |
| 廠商名稱 | `pInputText` | Required, not blank, at most 50 characters |
| 關鍵字 | `pInputText` | Required, not blank, at most 10 bytes (estimate) |
| 選單顯示名稱 | `pInputText` | Required, not blank, at most 200 characters |
| 課程頁顯示名稱 | `pInputText` | Required, not blank, at most 50 characters |
| 顯示順序 | `p-inputNumber`, no grouping | Required, default 0 |
| 圖片檔名 | `pInputText` | Optional, at most 50 bytes (estimate) |

After saving, the page goes to the partner's detail page, using the `pkid` the API returns on create. There are no lookups to load and no sub-panels.

### Sidebar

New group `課程管理 Course`, after `系統管理 Admin`: label `合作廠商 Partner`, icon `pi pi-building`, link `/partners`.

---

## Tests

Backend tests are xUnit integration tests through `CmsApiFixture` against a throwaway database, as for AppRole and PublishStatus.

The test database needs `Partner` and the tables that refer to it, so the fixture loads `course.sql` after `admin.sql`:
- `course.sql` and `admin.sql` both define `PublishStatus`. The fixture skips a `CREATE TABLE` for a table an earlier script already created.
- `course.sql` adds `Course.OtherInfo` twice: once in `CREATE TABLE Course`, then again with `ALTER TABLE ... ADD [OtherInfo]`, which fails. **The redundant `ALTER TABLE` line is removed from `course.sql`.** The CMS database has the column once, so the file then matches it.

`PartnersApiTests`: list order, keyword on each column, wildcards as literals, get, 404, create (returns the new pkid, trims, blank image saved as NULL, Chinese `AppKey` within 10 bytes), validation 400 per field (including byte limits and a character outside code page 950), update, update 404, delete, delete in use 409 (one test each for Course, Certification and PartnerCourseGroup), lookup order.

Frontend (Karma + Jasmine): service spec, and list, detail and form component specs (rendering, filter, session storage, delete, required fields, byte estimate, navigation to the new pkid). `app.spec.ts` checks the new menu group.

---

## Files

| File | Change |
|------|--------|
| `src/CMS.API/Models/Partner.cs`, `PartnerRequest.cs`, `PartnerQuery.cs` | New |
| `src/CMS.API/Models/Lookups.cs` | Add `PartnerLookup` |
| `src/CMS.API/Data/VarcharLengthAttribute.cs` | New |
| `src/CMS.API/Repositories/IPartnerRepository.cs`, `PartnerRepository.cs` | New |
| `src/CMS.API/Repositories/LookupRepository.cs` | Add `GetPartnersAsync` |
| `src/CMS.API/Controllers/PartnersController.cs` | New |
| `src/CMS.API/Controllers/LookupsController.cs` | Add `partners` |
| `src/CMS.API/Program.cs` | Register the repository |
| `src/CMS.API.Tests/PartnersApiTests.cs` | New |
| `src/CMS.API.Tests/CmsApiFixture.cs`, `CMS.API.Tests.csproj` | Also load `course.sql` |
| `database/course.sql` | Remove the duplicate `ALTER TABLE Course ADD [OtherInfo]` |
| `src/CMS.NG/src/app/core/models/partner.ts` | New |
| `src/CMS.NG/src/app/core/services/partner.service.ts`, `.spec.ts` | New |
| `src/CMS.NG/src/app/core/services/lookup.service.ts` | Add `getPartners` |
| `src/CMS.NG/src/app/features/partners/partner-{list,detail,form}/` | New (`.ts`, `.html`, `.scss`, `.spec.ts`) |
| `src/CMS.NG/src/app/app.routes.ts`, `app.ts`, `app.spec.ts` | Add routes, menu group, test |
| `docs/setup-notes.md` | Test database now also built from `course.sql` |

---

## Open questions

1. **`Seminar.Partner_pkid`** has no foreign key, so deleting a partner that seminars use leaves those seminars pointing at nothing. Should delete also refuse when a seminar uses the partner? (Default: no, following the schema.)
2. **`AppKey` uniqueness**: every existing `AppKey` is distinct, but the schema allows duplicates. Should the API refuse a duplicate? (Default: no.)
