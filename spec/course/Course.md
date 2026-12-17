# Build Spec for Course
- database schema: `.\database\course.sql`

## Summary

`Course` (課程) is the central entity: a training course offered by a partner, with its schedule, price, descriptive text and publish state. It belongs to a `Partner`, optionally to a `CourseGroup`, and has a `PublishStatus`. It is linked many-to-many to `Certification` and `JobCategory`, and four tables hang off it (`CourseFAQ`, `CourseRelatedLink`, `HotCourse`, `CourseRecomm`).

| Item | Detail |
|------|--------|
| Primary Key | `pkid` int IDENTITY |
| Foreign Keys | `Partner_pkid` → `Partner`; `CourseGroup_pkid` → `CourseGroup` (nullable); `PublishStatus_pkid` → `PublishStatus` |
| Required Fields | `Title`, `CourseId`, `ProdCourseId`, `FriendlyUrl`, `DisplayOrder`, `Partner_pkid`, `PublishStatus_pkid`, `ScheduleOn`, `ScheduleOff`, `Hour`, `ListPrice`, `LearningCredit`, `CanRepeat` |
| Unique | `CourseId` (index `IX_Course_UniqueCourseId` in the CMS database, **missing from `course.sql`**, see below) |
| N-N Relationships | `CourseInCertification` (Certification), `CourseJobCategories` (JobCategory) |
| Primary-Foreign Links | `CourseFAQ`, `CourseRelatedLink`, `HotCourse`, `CourseRecomm` (pages not built yet, so no links for now) |
| Query Filters | keyword, Partner, CourseGroup, PublishStatus, ScheduleOn range, ScheduleOff range, CanRepeat |
| Default Sort | `DisplayOrder ASC, pkid DESC` |

The CMS database has 1,084 courses: 436 上架中, 641 已下架, 7 草稿.

---

## Localization

### Chinese Table Name

- Course: 課程
- Description: 訓練課程主資料

### Chinese Column Names

The labels for the list columns are the ones you gave; the rest follow `sample1.spec.md`.

- pkid: 主代碼
- DisplayOrder: 顯示順序
- CourseId: 簡介代碼
- ProdCourseId: 科目代碼
- Title: 課程名稱
- OfficialTitle: 官方課程名稱
- FriendlyUrl: 友善網址
- Partner_pkid: 原廠
- CourseGroup_pkid: 課程群組
- PublishStatus_pkid: 上架狀態
- ScheduleOn: 上架日期
- ScheduleOff: 下架日期
- Hour: 時數
- ListPrice: 定價
- LearningCredit: 點數
- CanRepeat: 允許重聽
- Material: 教材
- Objective: 課程目標
- Target: 適合對象
- Prerequisites: 先備知識
- Outline: 課程大綱
- TowardCertOrExam: 考試／認證說明
- Note: 備註
- OtherInfo: 其他資訊
- Certifications: 認證
- JobCategories: 職務類別

---

## Required Fields

Required (NOT NULL), with the rules the API and the form apply:

| Field | Rule |
|-------|------|
| `Title` | not blank, at most 200 characters |
| `CourseId` | not blank, at most 50 **bytes** (varchar, see below), unique, **cannot be changed after creation** |
| `ProdCourseId` | not blank, at most 50 **bytes** |
| `FriendlyUrl` | not blank, at most 100 characters |
| `DisplayOrder` | whole number, default 0 |
| `Partner_pkid` | an existing partner |
| `PublishStatus_pkid` | an existing status |
| `ScheduleOn`, `ScheduleOff` | dates; `ScheduleOff` may not be earlier than `ScheduleOn` |
| `Hour` | whole number 0 to 32,767, default 0 |
| `ListPrice` | whole number 0 to 999,999,999, default 0 (`decimal(9,0)`) |
| `LearningCredit` | 0 to 99,999,999.9 with at most one decimal, default 0 (`decimal(9,1)`) |
| `CanRepeat` | checkbox, default off |

Optional (nullable): `OfficialTitle` (300 characters), `CourseGroup_pkid`, `Material` (500), `Objective` (4,000), `Target` (500), `Prerequisites` (4,000), `Outline`, `TowardCertOrExam` (no limit), `Note` (4,000), `OtherInfo` (4,000). Blank is saved as NULL.

Text is trimmed before saving. 42 existing courses have padding in `Title`, `CourseId`, `ProdCourseId` or `FriendlyUrl`, which is trimmed the next time each is saved.

### varchar columns

`CourseId` and `ProdCourseId` are `varchar` with code page 950, like `Partner.AppKey`: the length counts bytes (a Chinese character is 2) and a character outside the code page would be saved as `?`. The API reuses `VarcharLength`; the form reuses `maxVarcharBytes`.

### Text fields can hold HTML

Markup appears in `Outline` (112 courses), `Objective` (137), `Note` (376) and `Prerequisites` (24); none contains `<script`. The form edits the stored text as it is, in a plain text area. **The detail page shows it as plain text, tags included, never as HTML**, so stored markup can never run in the CMS. Rendering it is a possible follow-up.

---

## Foreign Keys

| Column | References | Label | Order | Notes |
|--------|------------|-------|-------|-------|
| `Partner_pkid` | `Partner` | `Name` | `DisplayOrder, pkid` | 66 options, so the select is filterable |
| `CourseGroup_pkid` | `CourseGroup` | `Description` | `pkid` | Nullable (a 清除 button, no "無" row). 215 options: filterable with virtual scroll |
| `PublishStatus_pkid` | `PublishStatus` | `Description` | `pkid` | 3 options |

The API returns each as a nested object (`partner`, `courseGroup`, `publishStatus`) and takes only the `pkid`s (`partnerPkid`, `courseGroupPkid`, `publishStatusPkid`) when saving. A pkid that does not exist is a 400 that names which one.

## Foreign-Primary Links

In the detail page, the three values link to their detail pages when those exist: `/partners/{pkid}`, `/course-groups/{pkid}` (only when not null). `PublishStatus` links to `/publish-statuses/{pkid}`. All three pages exist.

---

## Primary-Foreign Links

| Child table | FK | Label | Link target |
|-------------|----|-------|-------------|
| `CourseFAQ` | `Course_pkid` | 對應課程問答 | `/course-faqs?coursePkid={pkid}` |
| `CourseRelatedLink` | `Course_pkid` | 對應相關連結 | `/course-related-links?coursePkid={pkid}` |
| `HotCourse` | `Course_pkid` | 對應熱門課程 | `/hot-courses?coursePkid={pkid}` |
| `CourseRecomm` | `CourseId` / `RecommCourseId` (text, **no foreign key**) | 對應推薦課程 | `/course-recomms?courseId={CourseId}` |

None of these pages exists yet; add each link when its feature is built. Until then the detail page shows the first three as counts (`faqCount`, `relatedLinkCount`, `hotCourseCount`).

### Deleting a course

- The first three tables have NO ACTION foreign keys, so the database refuses to delete a course that has rows in them. The API turns that into a 409 that names the counts, e.g. 課程「ABC-1 …」仍有 2 個相關連結、1 個熱門課程設定，無法刪除. 276 of the 1,084 courses are in this state, and without the child pages they can only be freed up in SQL for now.
- `CourseInCertification` and `CourseJobCategories` cascade, so deleting a course removes its certification and job-category links. That is the intended cleanup of its own links. If the delete is refused, the cascade is rolled back with it.
- **`CourseRecomm` is not checked and not touched.** It refers to courses by their `CourseId` text, with no foreign key, and is already full of dangling references (895 of its 3,118 rows have an owner that is not a course, 781 a recommended course that is not). See the open question.

### Changing `CourseId`

`CourseRecomm` ties 3,118 recommendation rows to courses by `CourseId` text, so renaming a course would silently break them. `CourseId` is therefore **fixed once the course is created**: the form shows it read-only, and the API returns a 400 on the `CourseId` field if an update sends a different value. See the open question.

---

## N-N Relationships

### CourseInCertification (Course ↔ Certification)

- Junction columns `Course_pkid`, `Certification_pkid` (composite key).
- Options from `GET /api/lookups/certifications`: `pkid`, `title`, `partnerName`; label `{partnerName} {title}`, ordered by partner `DisplayOrder`, partner name, then title. (`Certification.Title` is `nchar(100)`, so `RTRIM` in the SQL.)
- Form: `p-multiselect`, filterable. Detail: the labels as tags.
- Request field `CertificationPkids: List<int>`; the response carries `certifications` (the labelled objects).

### CourseJobCategories (Course ↔ JobCategory)

- Junction columns `Course_pkid`, `JobCategory_pkid` (composite key).
- Options from `GET /api/lookups/job-categories`: `pkid`, `description`, ordered by `pkid`.
- Request field `JobCategoryPkids: List<short>`; the response carries `jobCategories`.

### Save pattern

Inside the same transaction as the course row: `DELETE` the course's rows from each junction table, then insert the distinct ids from the request. A certification or job category that does not exist rolls the whole save back (400). Repeated ids are ignored.

---

## Query Filters

All filters are combined with AND.

- **keyword**: LIKE on `Title`, `OfficialTitle`, `CourseId`, `ProdCourseId`, `FriendlyUrl` (not the long text columns), built with `SqlHelper.ToLikePattern`
- **partnerPkid**: exact match; options from `GET /api/lookups/partners`
- **courseGroupPkid**: exact match; options from `GET /api/lookups/course-groups`
- **publishStatusPkid**: exact match; options from `GET /api/lookups/publish-statuses`
- **scheduleOnFrom / scheduleOnTo**: `ScheduleOn` between, both inclusive, either optional
- **scheduleOffFrom / scheduleOffTo**: the same for `ScheduleOff`
- **canRepeat**: tri-state (not set, 是, 否)

---

## Lookup Endpoints Required

| Route | Status | Returns |
|-------|--------|---------|
| `GET /api/lookups/partners` | Exists | `pkid`, `name` |
| `GET /api/lookups/course-groups` | Exists | `pkid`, `description` |
| `GET /api/lookups/publish-statuses` | Exists | `pkid`, `description` |
| `GET /api/lookups/certifications` | New | `pkid`, `title`, `partnerName` |
| `GET /api/lookups/job-categories` | New | `pkid`, `description` |

---

## API Endpoints

| Method | Route | Success | Errors |
|--------|-------|---------|--------|
| `GET` | `/api/courses` | 200, list items | |
| `POST` | `/api/courses/query` | 200, list items | |
| `GET` | `/api/courses/{id:int}` | 200, the full course | 404 |
| `POST` | `/api/courses` | 201, the full course | 400 invalid or unknown reference, 409 `CourseId` taken |
| `PUT` | `/api/courses` (pkid in body) | 204 | 400 invalid, unknown reference or changed `CourseId`; 404 |
| `DELETE` | `/api/courses/{id:int}` | 204 | 404, 409 has FAQ, links or hot-course rows |

The two list endpoints return **list items without the long text and the N-N lists**: the text columns add up to about 2.4 MB across the 1,084 courses, and the list never shows them. The single-course endpoint returns everything.

Error `detail` texts:
- 404: 找不到課程「{id}」
- 409 on create: 簡介代碼「{courseId}」已存在
- 400 unknown reference: 所選的合作廠商不存在 / 所選的課程群組不存在 / 所選的上架狀態不存在 / 所選的認證不存在 / 所選的職務類別不存在
- 409 on delete: 課程「{courseId} {title}」仍有 {n} 則問答、{n} 個相關連結、{n} 個熱門課程設定，無法刪除 (only the non-zero parts)

Authentication is not implemented in this project, so the endpoints are open.

---

## Backend Notes

### Models

```csharp
public class CourseListItem             // list and query
{
    public int Pkid { get; set; }
    public int DisplayOrder { get; set; }
    public string CourseId { get; set; } = "";
    public string ProdCourseId { get; set; } = "";
    public string Title { get; set; } = "";
    public PartnerLookup Partner { get; set; } = new();
    public CourseGroupLookup? CourseGroup { get; set; }
    public PublishStatusLookup PublishStatus { get; set; } = new();
    public DateOnly ScheduleOn { get; set; }
    public DateOnly ScheduleOff { get; set; }
    public short Hour { get; set; }
    public decimal ListPrice { get; set; }
    public decimal LearningCredit { get; set; }
    public bool CanRepeat { get; set; }
}

public class Course : CourseListItem    // single course
{
    public string? OfficialTitle { get; set; }
    public string FriendlyUrl { get; set; } = "";
    public string? Material { get; set; }
    public string? Objective { get; set; }
    public string? Target { get; set; }
    public string? Prerequisites { get; set; }
    public string? Outline { get; set; }
    public string? TowardCertOrExam { get; set; }
    public string? Note { get; set; }
    public string? OtherInfo { get; set; }
    public List<CertificationLookup> Certifications { get; set; } = [];
    public List<JobCategoryLookup> JobCategories { get; set; } = [];
    public int FaqCount { get; set; }
    public int RelatedLinkCount { get; set; }
    public int HotCourseCount { get; set; }
}

public class CourseRequest : IValidatableObject
{
    public int? Pkid { get; set; }                       // ignored on create

    [Required] [StringLength(200)] public string Title { get; set; } = "";
    [StringLength(300)] public string? OfficialTitle { get; set; }
    [Required] [VarcharLength(50)] public string CourseId { get; set; } = "";
    [Required] [VarcharLength(50)] public string ProdCourseId { get; set; } = "";
    [Required] [StringLength(100)] public string FriendlyUrl { get; set; } = "";
    [Required] public int? DisplayOrder { get; set; }
    [Required] public short? PartnerPkid { get; set; }
    public short? CourseGroupPkid { get; set; }
    [Required] public byte? PublishStatusPkid { get; set; }
    [Required] public DateOnly? ScheduleOn { get; set; }
    [Required] public DateOnly? ScheduleOff { get; set; }
    [Required] [Range(0, 32767)] public int? Hour { get; set; }
    [Required] [Range(0, 999999999)] public decimal? ListPrice { get; set; }
    [Required] [Range(0, 99999999.9)] public decimal? LearningCredit { get; set; }
    [Required] public bool? CanRepeat { get; set; }
    [StringLength(500)] public string? Material { get; set; }
    [StringLength(4000)] public string? Objective { get; set; }
    [StringLength(500)] public string? Target { get; set; }
    [StringLength(4000)] public string? Prerequisites { get; set; }
    public string? Outline { get; set; }
    public string? TowardCertOrExam { get; set; }
    [StringLength(4000)] public string? Note { get; set; }
    [StringLength(4000)] public string? OtherInfo { get; set; }
    public List<int> CertificationPkids { get; set; } = [];
    public List<short> JobCategoryPkids { get; set; } = [];
    // Validate(): ListPrice is whole, LearningCredit has at most one decimal, ScheduleOff >= ScheduleOn
}

public class CourseQuery
{
    public string? Keyword { get; set; }
    public short? PartnerPkid { get; set; }
    public short? CourseGroupPkid { get; set; }
    public byte? PublishStatusPkid { get; set; }
    public DateOnly? ScheduleOnFrom { get; set; }
    public DateOnly? ScheduleOnTo { get; set; }
    public DateOnly? ScheduleOffFrom { get; set; }
    public DateOnly? ScheduleOffTo { get; set; }
    public bool? CanRepeat { get; set; }
}

// In Lookups.cs
public class CertificationLookup { int Pkid; string Title; string PartnerName; }
public class JobCategoryLookup  { short Pkid; string Description; }
```

### SQL

The list joins the three tables with Dapper multi-mapping (`splitOn: "Pkid,Pkid,Pkid"`); `CourseGroup` is a `LEFT JOIN` and maps to `null`.

```sql
-- list
SELECT c.pkid, c.DisplayOrder, c.CourseId, c.ProdCourseId, c.Title,
       c.ScheduleOn, c.ScheduleOff, c.Hour, c.ListPrice, c.LearningCredit, c.CanRepeat,
       p.pkid AS Pkid, p.Name,
       g.pkid AS Pkid, g.Description,
       s.pkid AS Pkid, s.Description
FROM Course c
JOIN Partner p ON p.pkid = c.Partner_pkid
LEFT JOIN CourseGroup g ON g.pkid = c.CourseGroup_pkid
JOIN PublishStatus s ON s.pkid = c.PublishStatus_pkid
WHERE (@Keyword IS NULL OR c.Title LIKE @Keyword OR c.OfficialTitle LIKE @Keyword OR c.CourseId LIKE @Keyword
       OR c.ProdCourseId LIKE @Keyword OR c.FriendlyUrl LIKE @Keyword)
  AND (@PartnerPkid IS NULL OR c.Partner_pkid = @PartnerPkid)
  AND (@CourseGroupPkid IS NULL OR c.CourseGroup_pkid = @CourseGroupPkid)
  AND (@PublishStatusPkid IS NULL OR c.PublishStatus_pkid = @PublishStatusPkid)
  AND (@ScheduleOnFrom IS NULL OR c.ScheduleOn >= @ScheduleOnFrom)
  AND (@ScheduleOnTo IS NULL OR c.ScheduleOn <= @ScheduleOnTo)
  AND (@ScheduleOffFrom IS NULL OR c.ScheduleOff >= @ScheduleOffFrom)
  AND (@ScheduleOffTo IS NULL OR c.ScheduleOff <= @ScheduleOffTo)
  AND (@CanRepeat IS NULL OR c.CanRepeat = @CanRepeat)
ORDER BY c.DisplayOrder, c.pkid DESC
```

One course: the same joins with every column, plus the N-N labels and counts on the same connection:

```sql
SELECT RTRIM(x.Title) AS Title, x.pkid, p.Name AS PartnerName FROM CourseInCertification ci
  JOIN Certification x ON x.pkid = ci.Certification_pkid JOIN Partner p ON p.pkid = x.Partner_pkid
  WHERE ci.Course_pkid = @pkid ORDER BY p.DisplayOrder, p.Name, x.Title
SELECT j.pkid, j.Description FROM CourseJobCategories cj
  JOIN JobCategory j ON j.pkid = cj.JobCategory_pkid WHERE cj.Course_pkid = @pkid ORDER BY j.pkid
SELECT (SELECT COUNT(*) FROM CourseFAQ WHERE Course_pkid = @pkid),
       (SELECT COUNT(*) FROM CourseRelatedLink WHERE Course_pkid = @pkid),
       (SELECT COUNT(*) FROM HotCourse WHERE Course_pkid = @pkid)
```

Write (one transaction each; the three varchar-or-text parameters that are `varchar` are sent as `DbString`):

```sql
-- INSERT (every writable column; pkid is IDENTITY)
INSERT INTO Course (Title, OfficialTitle, CourseId, ProdCourseId, FriendlyUrl, DisplayOrder, Partner_pkid,
    CourseGroup_pkid, PublishStatus_pkid, ScheduleOn, ScheduleOff, Hour, ListPrice, LearningCredit,
    Material, Objective, Target, Prerequisites, Outline, TowardCertOrExam, Note, CanRepeat, OtherInfo)
VALUES (...);
SELECT CAST(SCOPE_IDENTITY() AS int);

-- UPDATE: the same columns except CourseId
-- first: SELECT CourseId FROM Course WHERE pkid = @Pkid  (missing = 404; different after trimming = 400)

-- DELETE
DELETE FROM Course WHERE pkid = @pkid     -- 547 means FAQ, links or hot-course rows exist
```

A foreign key error (547) on save is mapped to the Chinese message by the constraint name in the error (`FK_Course_Partner`, `FK_Course_CourseGroup`, `FK_Course_PublishStatus`, `FK_CourseInCertification_Certification`, `FK_CourseJobCategories_JobCategory`). A duplicate key (2601 or 2627) on create is the 409.

### Special column notes

- `Hour`, `ListPrice` and `LearningCredit` have database defaults of 0; the form starts with those.
- `DateOnly` columns use the existing type handler. `LearningCredit` arrives as `12.0` and is shown with one decimal.
- `Title` and the long text are `nvarchar`, so no `RTRIM` is needed; `Certification.Title` (`nchar(100)`) needs it.

### RowAudit

Written by the repository on insert, update and delete: see "RowAudit" in `docs/feature-notes.md`.

---

## Frontend Notes

### Routes

| Path | Title | Component |
|------|-------|-----------|
| `/courses` | 課程 Course | `CourseList` |
| `/courses/new` | 新增課程 | `CourseForm` |
| `/courses/:id` | 檢視課程 | `CourseDetail` |
| `/courses/:id/edit` | 編輯課程 | `CourseForm` |

### List

Columns, in the order you gave: 主代碼, 顯示順序, 簡介代碼, 科目代碼, 課程名稱, 原廠 (`partner.name`), 課程群組 (`courseGroup.description`, blank when none), 上架狀態 (`publishStatus.description`), 上架日期, 下架日期 (`yyyy/MM/dd`), 時數, 定價 (thousands separators), 點數 (one decimal), 允許重聽 (是 / 否), then 操作 (檢視, 編輯, 刪除). All but 操作 are sortable; the table is wide, so it scrolls sideways.

- Default sort 顯示順序 ascending (the API's order breaks ties), 20 rows per page.
- Filter drawer: 關鍵字; 原廠, 課程群組 and 上架狀態 as `p-select` (`appendTo="body"`, `[filter]="true"`; 課程群組 also virtual scroll); 上架日期 and 下架日期 as two `p-datepicker` each (from, to); 允許重聽 as a 是 / 否 select.
- The drawer's lookups load once with `forkJoin` when the list opens.
- Delete confirmation, through the `#message` template: 確定要刪除主代碼 **{pkid}**「{title}」？

### Session Storage Keys

| Key | Contents |
|-----|----------|
| `course-list-filters` | Last query filter values (dates as `yyyy-MM-dd`) |
| `course-list-sort` | `{ sortField, sortOrder }` |
| `course-list-page` | `{ first, rows }` |

Incoming query params from the future child pages (`partnerPkid`, `courseGroupPkid`, `publishStatusPkid`) are not handled yet.

### Detail

Cards: 基本資料 (all identifying fields; the three references link to their pages), 排程與價格, 課程內容 (the long text as plain text, line breaks kept), 認證與職務類別 (tags), and the three child counts. 返回 and 編輯 buttons.

### Form

| Field | Control |
|-------|---------|
| 主代碼 | read-only text when editing, absent when adding |
| 課程名稱, 官方課程名稱, 友善網址 | `pInputText` |
| 簡介代碼 | `pInputText`; **read-only when editing** |
| 科目代碼 | `pInputText` |
| 顯示順序, 時數 | `p-inputNumber`, whole, no grouping |
| 原廠, 課程群組, 上架狀態 | `p-select` as in the filters; 課程群組 has `showClear` |
| 上架日期, 下架日期 | `p-datepicker` (Date ↔ `yyyy-MM-dd` by local date parts, never `toISOString`) |
| 定價 | `p-inputNumber`, whole |
| 點數 | `p-inputNumber`, one fixed decimal |
| 允許重聽 | `p-checkbox` (binary) |
| 教材, 適合對象 | text area, 3 rows |
| 課程目標, 先備知識, 課程大綱, 考試／認證說明, 備註, 其他資訊 | text area, 6 rows |
| 認證, 職務類別 | `p-multiselect`, filterable, `[maxSelectedLabels]="9999"`, chips wrapped via `::ng-deep` |

- Sections: 基本資料, 排程與價格, 課程內容, 認證與職務類別.
- All lookups and, when editing, the course load together with `forkJoin`.
- **下架日期 default**: when adding, choosing 上架日期 sets 下架日期 to the same date ten years later, as in `sample1.spec.md`, but only until 下架日期 has been touched; it never overwrites a loaded or edited value.
- The form marks an invalid 下架日期 (earlier than 上架日期) with the same message as the API.
- After saving, the page goes to the detail page, using the `pkid` the API returns on create.

New shared helper `core/utils/date.util.ts`: `toIsoDate(Date)`, `parseIsoDate(string)` (both local), `addYears(Date, n)`.

### Sidebar

Existing group `課程管理 Course`, after 課程群組 CourseGroup: label `課程 Course`, icon `pi pi-book`, link `/courses`.

---

## Tests

Backend tests are xUnit integration tests through `CmsApiFixture`, as before. The fixture seeds two certifications and two job categories; each test creates the courses it needs through the API, so the earlier tests' course counts do not change.

`CoursesApiTests`:
- list: order (`DisplayOrder`, then `pkid` descending), nested partner / group / status (group `null`), no long text in the JSON, each keyword column, wildcards as literals, each filter and the date ranges (inclusive, one-sided), combinations
- get: every field, labelled N-N lists, child counts, 404
- create: 201 with the new pkid and N-N rows, trimming, blank text as NULL, defaults, repeated N-N ids, `CourseId` 409 (also when only the case differs), a 400 per field (including the byte limits, the ranges, `ListPrice` with a fraction, two decimals in `LearningCredit`, `ScheduleOff` before `ScheduleOn`), and a 400 naming each unknown reference with nothing saved
- update: every field and the N-N lists replaced; `CourseId` unchanged OK (also with different padding), changed 400; 404; an unknown reference rolls back the N-N change
- delete: removes the course and its junction rows only; refused with a 409 and counts for a FAQ, a related link and a hot-course row, with the junction rows still there; 404; `CourseRecomm` rows neither block nor disappear
- lookups: certifications and job categories, slim and ordered

The unique index must exist in the test database, so the earlier tests that insert courses by SQL (`PartnersApiTests`, `CourseGroupsApiTests`) now give each course its own `CourseId`.

Frontend (Karma + Jasmine): service, `date.util`, and list, detail and form specs (rendering the joined names, filters and their session storage, delete, required fields, the byte limit, the dates and the 下架日期 default, the number rules, locked `CourseId`, N-N selection, saving and navigating). `app.spec.ts` checks the menu entry.

---

## Files

| File | Change |
|------|--------|
| `database/course.sql` | **Add `IX_Course_UniqueCourseId`** (unique, on `CourseId`) |
| `src/CMS.API/Models/Course.cs`, `CourseListItem.cs`, `CourseRequest.cs`, `CourseQuery.cs` | New |
| `src/CMS.API/Models/Lookups.cs` | Add `CertificationLookup`, `JobCategoryLookup` |
| `src/CMS.API/Repositories/ICourseRepository.cs`, `CourseRepository.cs` | New |
| `src/CMS.API/Repositories/LookupRepository.cs` | Add certifications and job categories |
| `src/CMS.API/Controllers/CoursesController.cs` | New |
| `src/CMS.API/Controllers/LookupsController.cs` | Add `certifications`, `job-categories` |
| `src/CMS.API/Program.cs` | Register the repository |
| `src/CMS.API.Tests/CoursesApiTests.cs` | New |
| `src/CMS.API.Tests/CmsApiFixture.cs` | Seed certifications and job categories |
| `src/CMS.API.Tests/PartnersApiTests.cs`, `CourseGroupsApiTests.cs` | Unique `CourseId` per inserted course |
| `src/CMS.NG/src/app/core/models/course.ts` | New |
| `src/CMS.NG/src/app/core/services/course.service.ts`, `.spec.ts` | New |
| `src/CMS.NG/src/app/core/services/lookup.service.ts` | Add `getCertifications`, `getJobCategories` |
| `src/CMS.NG/src/app/core/utils/date.util.ts`, `.spec.ts` | New |
| `src/CMS.NG/src/app/features/courses/course-{list,detail,form}/` | New (`.ts`, `.html`, `.scss`, `.spec.ts`) |
| `src/CMS.NG/src/app/app.routes.ts`, `app.ts`, `app.spec.ts` | Add routes, menu entry, test |
| `docs/setup-notes.md` | Note the unique index and the HTML text fields |

---

## Open questions

Each has a default, which is what the spec above describes.

1. **`CourseRecomm` on delete.** It has no foreign key and is already full of dangling rows. Default: deleting a course neither refuses nor removes its recommendation rows. The alternatives are to refuse (409) while any exist, or to delete the course's own rows.
2. **Renaming `CourseId`.** Default: not allowed after creation, because 3,118 `CourseRecomm` rows point at the text. The alternative is to allow it and update `CourseRecomm` in the same transaction.
3. **`ScheduleOff` before `ScheduleOn`.** Default: refused, as it can only be a mistake. One existing course, `NINS-1` (pkid 1980: 2023-02-17 to 2013-12-17), already breaks the rule, so saving it will require fixing its dates first. The alternative is not to check.
4. **Default sort.** Default: `DisplayOrder ASC, pkid DESC` (the `/crud` rule). `sample1.spec.md` says `CourseId ASC` instead.

Not in this spec, although `sample1.spec.md` describes them: the copy-course action and the inline related-link and recommended-course panels. They belong with the child features.

---

## PDF for customers (匯出 PDF)

Design, print rules, tests and manual checklist: `docs/designs/course-pdf.md`. Frontend only; no API or database change.

- 匯出 PDF on the detail page, between 返回 and 編輯, calls `window.print()`; the user picks 「另存為 PDF」. The suggested file name is the `CourseId`.
- Enabled only when `PublishStatus_pkid` is 2 (上架中) and today is within 上架日期 to 下架日期, both included. Otherwise it is disabled, with the reason under the buttons.
- `CoursePrintSheet` (`features/courses/course-print-sheet/`) holds the A4 sheet. It has the customer fields only, with the labels of the public course page; empty fields are left out. 備註, 其他資訊, the codes, dates, status, group, credit and counts are never printed.
- `htmlToText` (`core/utils/html-to-text.util.ts`) turns the long text columns into plain text.
