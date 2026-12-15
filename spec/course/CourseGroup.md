# Build Spec for CourseGroup
- database schema: `.\database\course.sql`

## Summary

`CourseGroup` (課程群組) is a small list of course series such as 轉職培訓, ITIL系列認證 or Oracle SQL/DB系列課程. Each course may belong to one group, and a `PartnerCourseGroup` row places a group under a partner. The table has only a key and a description.

| Item | Detail |
|------|--------|
| Primary Key | `pkid` smallint IDENTITY |
| Foreign Keys | N/A |
| Required Fields | `Description` |
| N-N Relationships | N/A |
| Primary-Foreign Links | `Course` (via `CourseGroup_pkid`), `PartnerCourseGroup` (pages not built yet, so no links for now) |
| Query Filters | keyword (Description) |
| Default Sort | `pkid DESC` |

The CMS database has 215 groups (`pkid` 3 to 260). 168 hold courses (1,084 courses in total, all of which have a group), 136 are used by a `PartnerCourseGroup`, and 25 are unused.

---

## Localization

### Chinese Table Name

- CourseGroup: 課程群組
- Description: 課程所屬的系列群組

### Chinese Column Names

- pkid: 主代碼
- Description: 群組名稱

Two read-only counts are shown next to the columns:

- CourseCount: 課程數
- PartnerCourseGroupCount: 合作廠商課程群組數

---

## Required Fields

Required (NOT NULL):
- `Description`: not blank, at most 100 characters (the longest existing one is 45)

Optional (nullable): none.

Descriptions are trimmed before saving. Two existing groups have a trailing space (`Check Point系列認證課程 `, `恆逸程式設計開發必修 `), which is trimmed the next time each is saved.

The schema does not make `Description` unique, and two groups already share a name (`CompTIA認證專案管理課程`: 246 and 247; `Red Hat OpenShift/Ansible系列`: 152 and 153). Neither the form nor the API refuses duplicates. See the open question at the end.

---

## Foreign Keys

N/A

## Foreign-Primary Links

N/A

---

## Primary-Foreign Links

| Child table | FK column | Label | Link target |
|-------------|-----------|-------|-------------|
| `Course` | `CourseGroup_pkid` (nullable) | 對應課程 | `/courses?courseGroupPkid={pkid}` |
| `PartnerCourseGroup` | `CourseGroup_pkid` | 對應合作廠商課程群組 | `/partner-course-groups?courseGroupPkid={pkid}` |

Neither page exists yet. Add each link when its child feature is built. Until then the list and detail pages show the two counts instead.

### Deleting a group: the cascade

`FK_Course_CourseGroup` is declared `ON DELETE CASCADE`, **so the database itself would delete a group's courses along with the group**, and without any error whenever those courses have no FAQ, related link or hot-course rows (the foreign keys from those tables are NO ACTION and would stop it otherwise). In the CMS database, 154 of the 215 groups hold such courses. Only `PartnerCourseGroup` (NO ACTION) would block a plain delete.

So the API must not leave this to the foreign key. It refuses to delete a group that has any course or any `PartnerCourseGroup`, with a 409. The check and the delete are one statement, with the range locked, so a course cannot be added in between.

The schema itself is not changed. Anyone deleting a group by hand in SQL still gets the cascade.

---

## N-N Relationships

N/A

---

## Query Filters

- **keyword**: string. LIKE on `Description`, built with `SqlHelper.ToLikePattern`

---

## Lookup Endpoints Required

Added for the future Course and PartnerCourseGroup forms:

| Route | Status | Returns |
|-------|--------|---------|
| `GET /api/lookups/course-groups` | New | `pkid`, `description`, ordered by `pkid ASC` (as in `sample1.spec.md`) |

---

## API Endpoints

| Method | Route | Success | Errors |
|--------|-------|---------|--------|
| `GET` | `/api/course-groups` | 200 | |
| `POST` | `/api/course-groups/query` | 200 | |
| `GET` | `/api/course-groups/{id:int}` | 200 | 404 |
| `POST` | `/api/course-groups` | 201, with the new `pkid` | 400 invalid |
| `PUT` | `/api/course-groups` (pkid in body) | 204 | 400 invalid, 404 |
| `DELETE` | `/api/course-groups/{id:int}` | 204 | 404, 409 in use |

Error `detail` texts:
- 404: 找不到課程群組「{id}」
- 409 on delete: 課程群組「{name}」仍有 {n} 門課程、{m} 個合作廠商課程群組，無法刪除

Authentication is not implemented in this project, so the endpoints are open.

---

## Backend Notes

### Models

```csharp
public class CourseGroup
{
    public short Pkid { get; set; }
    public string Description { get; set; } = "";

    /// <summary>Number of courses in the group.</summary>
    public int CourseCount { get; set; }

    /// <summary>Number of PartnerCourseGroup rows that use the group.</summary>
    public int PartnerCourseGroupCount { get; set; }
}

public class CourseGroupRequest
{
    /// <summary>Ignored on create, where the database assigns it; identifies the group on update.</summary>
    public short Pkid { get; set; }

    [Required(ErrorMessage = "群組名稱為必填")]
    [StringLength(100, ErrorMessage = "群組名稱不可超過 100 字")]
    public string Description { get; set; } = "";
}

public class CourseGroupQuery
{
    public string? Keyword { get; set; }
}

// In Lookups.cs
public class CourseGroupLookup
{
    public short Pkid { get; set; }
    public string Description { get; set; } = "";
}
```

### SQL

```sql
-- SELECT
SELECT g.pkid, g.Description,
       (SELECT COUNT(*) FROM Course c WHERE c.CourseGroup_pkid = g.pkid) AS CourseCount,
       (SELECT COUNT(*) FROM PartnerCourseGroup p WHERE p.CourseGroup_pkid = g.pkid) AS PartnerCourseGroupCount
FROM CourseGroup g
WHERE (@Keyword IS NULL OR g.Description LIKE @Keyword)
ORDER BY g.pkid DESC

-- INSERT
INSERT INTO CourseGroup (Description) VALUES (@Description);
SELECT CAST(SCOPE_IDENTITY() AS smallint);

-- UPDATE
UPDATE CourseGroup SET Description = @Description WHERE pkid = @Pkid

-- DELETE: one statement, so the check and the delete cannot be separated
DELETE FROM CourseGroup
WHERE pkid = @pkid
  AND NOT EXISTS (SELECT 1 FROM Course WITH (HOLDLOCK) WHERE CourseGroup_pkid = @pkid)
  AND NOT EXISTS (SELECT 1 FROM PartnerCourseGroup WITH (HOLDLOCK) WHERE CourseGroup_pkid = @pkid)
```

When the delete removes no row, the repository looks the group up: missing means 404, present means in use (409). A foreign key error (547) from a `PartnerCourseGroup` added at the last moment is also answered with the 409.

### RowAudit

Not written, as for the other features: the project has no authentication to supply `RowAudit.UserName`.

---

## Frontend Notes

### Routes

| Path | Title | Component |
|------|-------|-----------|
| `/course-groups` | 課程群組 CourseGroup | `CourseGroupList` |
| `/course-groups/new` | 新增課程群組 | `CourseGroupForm` |
| `/course-groups/:id` | 檢視課程群組 | `CourseGroupDetail` |
| `/course-groups/:id/edit` | 編輯課程群組 | `CourseGroupForm` |

### Model

```ts
export interface CourseGroup {
  pkid: number;
  description: string;
  courseCount: number;
  partnerCourseGroupCount: number;
}

/** `pkid` is ignored on create and identifies the group on update; the counts are read-only. */
export interface CourseGroupRequest {
  pkid: number;
  description: string;
}

export interface CourseGroupQuery {
  keyword: string | null;
}

export interface CourseGroupLookup {
  pkid: number;
  description: string;
}
```

### List

- Columns: 主代碼, 群組名稱, 課程數, 合作廠商課程群組數, 操作 (檢視, 編輯, 刪除). All but 操作 are sortable.
- Default sort 主代碼 descending, 20 rows per page.
- Filter drawer: 關鍵字 only.
- Delete confirmation, through the `#message` template: 確定要刪除主代碼 **{pkid}**「{description}」？ A group with courses is refused by the API, and the message says how many.

### Session Storage Keys

| Key | Contents |
|-----|----------|
| `course-group-list-filters` | Last query filter values |
| `course-group-list-sort` | `{ sortField, sortOrder }` |
| `course-group-list-page` | `{ first, rows }` |

### Detail

One card with 主代碼, 群組名稱, 課程數 and 合作廠商課程群組數, with 返回 and 編輯 buttons.

### Form

| Field | Control | Rules |
|-------|---------|-------|
| 主代碼 | Shown read-only when editing; not shown when adding | |
| 群組名稱 | `pInputText` | Required, not blank, at most 100 characters |

After saving, the page goes to the group's detail page, using the `pkid` the API returns on create. There are no lookups to load and no sub-panels.

### Sidebar

Existing group `課程管理 Course`, after 合作廠商 Partner: label `課程群組 CourseGroup`, icon `pi pi-sitemap`, link `/course-groups`.

---

## Tests

Backend tests are xUnit integration tests through `CmsApiFixture` against a throwaway database. `course.sql` is already loaded, and `ResetDataAsync` already clears `CourseGroup`. It will seed three groups.

`CourseGroupsApiTests`: list order and counts, keyword (including wildcards as literals), get, 404, create (new pkid, trimming), validation 400, update, update 404, delete of an unused group, and **delete refused with 409 when the group has a course that would otherwise cascade (the course must still exist afterwards)**, when it has a `PartnerCourseGroup`, and when it has both. Also the lookup order.

Frontend (Karma + Jasmine): service spec, and list, detail and form component specs. `app.spec.ts` checks the new menu entry.

---

## Files

| File | Change |
|------|--------|
| `src/CMS.API/Models/CourseGroup.cs`, `CourseGroupRequest.cs`, `CourseGroupQuery.cs` | New |
| `src/CMS.API/Models/Lookups.cs` | Add `CourseGroupLookup` |
| `src/CMS.API/Repositories/ICourseGroupRepository.cs`, `CourseGroupRepository.cs` | New |
| `src/CMS.API/Repositories/LookupRepository.cs` | Add `GetCourseGroupsAsync` |
| `src/CMS.API/Controllers/CourseGroupsController.cs` | New |
| `src/CMS.API/Controllers/LookupsController.cs` | Add `course-groups` |
| `src/CMS.API/Program.cs` | Register the repository |
| `src/CMS.API.Tests/CourseGroupsApiTests.cs` | New |
| `src/CMS.API.Tests/CmsApiFixture.cs` | Seed three course groups |
| `src/CMS.NG/src/app/core/models/course-group.ts` | New |
| `src/CMS.NG/src/app/core/services/course-group.service.ts`, `.spec.ts` | New |
| `src/CMS.NG/src/app/core/services/lookup.service.ts` | Add `getCourseGroups` |
| `src/CMS.NG/src/app/features/course-groups/course-group-{list,detail,form}/` | New (`.ts`, `.html`, `.scss`, `.spec.ts`) |
| `src/CMS.NG/src/app/app.routes.ts`, `app.ts`, `app.spec.ts` | Add routes, menu entry, test |
| `spec/course/Partner.md` | Correct the count of partners with padded names (two, not one) |

---

## Open question

**Duplicate names.** Two pairs of groups already share a name, which looks identical in a dropdown. Should the API refuse a new or renamed group whose name another group already has (409)? Default: no, following the schema, which would also stop you from saving an old duplicate without renaming it.
