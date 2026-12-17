# Design: Save course detail as PDF

Status: APPROVED by the owner on 2026-12-17, after CEO, design, developer experience and engineering reviews
Related: `docs/memos/course-pdf.md` (decision memo). This design replaces the memo's "do not build yet" decision.

This is the document to build from. It must be complete before the first code change.

## Problem

A sales / course advisor who wants to give a customer one course's information as a file has no clean way to get it from
the CMS. Printing the 檢視課程 page (`/courses/:id`) includes the sidebar and buttons, exposes internal fields, and shows
raw HTML tags in the long text.

Build: a button on the course detail page that produces a customer-ready A4 PDF of that one course.

No one has asked for it; the only mention is 列印PDF in `spec/sample1.spec.md`. The owner accepts that risk because the first
version is small and easy to remove. How advisors send course information today is unknown. The known alternative is the
public course page, which already has a 友善列印 button and also shows class dates and places.

## Decisions

- **Generation:** in the browser, with `window.print()` and a print-only layout. The user picks "Save as PDF" in the print
  dialog. No new package, no API, database or route change.
- **Where:** a button 匯出 PDF on the course detail page, between 返回 and 編輯, shown once the course is loaded. One course at a time.
- **Who:** any signed-in user who can open the page. The button adds no role check. Per `docs/adr/0001` the menu is not a data boundary.
- **Only courses on sale:** `publishStatus.pkid` is 2 (上架中, a named constant) and today is within 上架日期 to 下架日期, both
  included. This prevents mistakes; it is not security. Limit: a course with another published status cannot be exported.
- **Customer version only.** Never printed: 主代碼, 科目代碼, 友善網址, 顯示順序, 課程群組, 上架狀態, 上架日期, 下架日期, 點數, 允許重聽, 備註, 其他資訊 and
  the related-row counts. The public course URL under the QR code contains the pkid and is already public.
- **Accepted cost:** for a course on sale, Ctrl+P prints the customer sheet, so the internal page of that course can no
  longer be printed. For every other course, and every other page, printing stays as it is.
- **Not in this version:** company name or logo, advisor name and contact, tax note, usage tracking, bulk export.

Rejected: a PDF made by `CMS.API` (PDF package and licence, Chinese fonts on the server, a second QR implementation;
reconsider for bulk or automatic sending) and a PDF library in the browser (large font download, second layout language).

## What is printed

In this order. Chinese labels are those of the public course page, at the owner's request. 簡介代碼, 原廠, 認證 and 職務類別 have no label
there, so they keep the CMS words. CMS screens keep their own labels.

| CMS field | Printed label |
|---|---|
| 課程名稱 | none, title (`h1`) |
| 官方課程名稱 | none, subtitle; left out when empty or equal to 課程名稱 |
| 簡介代碼 | 簡介代碼 Course ID |
| 原廠 | 原廠 Vendor |
| 時數 | 時數 Duration, as `40 小時 hours` |
| 定價 | 費用 List Price, as `NT$ 12,500` |
| QR code | none, with the public URL under it |
| 教材 | 教材 Materials |
| 課程目標 | 課程目標 Objectives |
| 適合對象 | 適合對象 Target Audience |
| 先備知識 | 預備知識 Prerequisites |
| 課程大綱 | 課程內容 Course Outline |
| 考試／認證說明 | 學會技能 Skills You Will Gain |
| 認證 | 認證 Certifications, each `partnerName title`, separated by 、 |
| 職務類別 | 職務類別 Job Categories, separated by 、 |

- An empty field is left out with its label: no text after conversion, an empty list, or 0 for 定價 and 時數. A course without any long
  text can still be exported.
- Content is printed as stored. There is no translation.
- `資料日期 As of yyyy/MM/dd` stands under the facts, so page 1 never shows an undated price.
- After the last field, once: `資料日期 As of 2026/12/17　價格與內容以課程網頁為準。See the course page for the current price and content.`
- The date is the day the page loaded the course, not the day of printing.
- The suggested file name is `{CourseId}.pdf`.

```
+--------------------------------------------------+
| 課程名稱                              [QR 30 mm] |
| 官方課程名稱                           public URL|
| 簡介代碼 Course ID：…   原廠 Vendor：…           |
| 時數 Duration：…        費用 List Price：…       |
| 資料日期 As of …                                 |
|==================================================|
| 教材 Materials                                   |
| ------------------------------------------------ |
| text …                                           |
| (other sections, one column)                     |
| closing line                                     |
+--------------------------------------------------+
```

### Print styles

A4 portrait, black on white, app font stack, `color: #000` set explicitly. Global `h1`, `h2` and `.card` styles do not apply.

| Element | Style |
|---|---|
| Title | 20pt bold, wraps, never cut |
| Subtitle | 12pt, `#444` |
| Facts, as `簡介代碼 Course ID：SEC-1` | 10.5pt, two columns; missing facts close up in order |
| 資料日期 under the facts | 8.5pt |
| Rule under the title block | 1pt |
| Section heading (`h2`) | 12pt bold, 0.5pt rule below, 6 mm above, closer to its own text than to the section before |
| Body | 10.5pt, line height 1.5, `orphans: 2; widows: 2` |
| Closing line | 8.5pt, `#444`, never split; may stand alone on a last page |
| QR code | canvas 30 mm wide, no border, column about 45 mm; URL 8pt, black, not underlined, may wrap |

A heading stays with the first lines of its text. The title block with the QR code is never split.

## On screen

- The button is a native `<button pButton type="button">`. `p-button` does not pass `aria-describedby` to the real button.
- One line of visible text, not a tooltip, is the last child of `.page-header`: own full-width row, right-aligned, 0.9rem, `#64748b`,
  linked to the button with `aria-describedby`. `.actions` may wrap on narrow screens.
- Course on sale: 「在列印視窗選擇「另存為 PDF」」. Otherwise the button is disabled and the line gives the first rule that fails:
  1. 「上架狀態為「{狀態}」，不是「上架中」，無法匯出。請洽課程資料管理人員。」
  2. 「上架日期 yyyy/MM/dd 尚未到，無法匯出。請於上架後再匯出，或洽課程資料管理人員。」
  3. 「已過下架日期 yyyy/MM/dd，無法匯出。請洽課程資料管理人員。」
- No toast and no loading state: the browser does not report save or cancel. Focus returns to the button.
- When the course fails to load there is no button and no sheet.
- Supported: desktop Chrome and Edge. Other browsers get the same button, untested.

## How it is built

```
App (app-root) -- styles.scss: one @media print block, body:has(app-course-print-sheet)
 +- CourseDetail -- CourseService.get (existing)
     +- today, taken once --> courseExportBlock(course, today) --> button, line, sheet
     +- cards (existing; hidden in print when the sheet is present)
     +- CoursePrintSheet -- computed sections --> htmlToText
         +- CourseQrCode (existing)
         +- beforeprint / afterprint --> Title
```

- **`CoursePrintSheet`** (`features/courses/course-print-sheet/`) takes the loaded `Course`. `CourseDetail` places it after its cards, only
  for a course on sale. It is `display: none` on screen and `display: block` in print. It builds its sections once with `computed()`,
  not in a method the template calls.
- **`courseExportBlock(course, today)`**, a pure function beside the sheet, returns the reason text, or null when the course can be exported.
  Button, line and sheet all use it. It compares `yyyy-MM-dd` text, with today from `toIsoDate`. `CourseDetail` takes today's date
  once, when the course loads, and the printed dates use the same value.
- **Title:** the sheet listens to `beforeprint` (sets the title to the CourseId through Angular's `Title`) and `afterprint` (restores it), so
  Ctrl+P suggests the same file name. The old title is saved only when none is saved, and cleared on restore. If the
  sheet is destroyed while the title is changed, it restores it.

### Print rules

All in one commented `@media print` block in `styles.scss`, so they can be removed in one piece. Only the page header and cards are
hidden in `course-detail.scss`, with `:host:has(app-course-print-sheet)`. No body class, service or flag.

- **Use `!important`** on rules that override `App` or `CourseQrCode`. Angular adds an attribute to every component style, so a plain `main`,
  `.menu-toggle`, `canvas` or `figcaption` rule loses.
- **Page type on `body`:** `body:has(app-course-print-sheet) { page: course-sheet }` with `@page course-sheet { size: A4; margin: 0 }`. Margin 0
  leaves the browser no room for its header and footer, which can hold the CMS address. **Never put `page` on the sheet or
  another component.** A component is `display: inline` by default, `page` then does nothing, and the CMS URL prints on every
  page; with block ancestors a blank first page carries it.
- **Margins** come from a table: `thead` and `tfoot` are empty 15 mm spacers, which the browser repeats on every page, plus 15 mm side
  padding. The content is the single body cell.
- **`main`:** no margin, padding, `min-height` or transition, also in the `.menu-hidden` state.
- **Hide** the sidebar, `.menu-toggle`, `p-toast`, the QR download button, and every child of `body` except `app-root` (the 異動紀錄 dialog
  and its mask are there). Do not select by PrimeNG class.
- **`html` and `body`** get a white background. `body` also loses the padding and hidden overflow an open dialog gives it.

### `htmlToText(value: string | null): string`

In `core/utils/html-to-text.util.ts`. The sheet shows the result through normal interpolation with `white-space: pre-wrap`. `innerHTML` is never
used, and parsed nodes never join the page. Null or empty gives `''`. It does not throw on malformed markup. Three pure steps:

1. **Escape what is not a tag.**
   - Remove comments (`<!--` to `-->`) and declarations (`<!` to the next `>`). One with no end is escaped and kept as text.
   - A known tag is `<` or `</`, a listed name in any letter case, then white space, `/` or `>`, with a `>` later in the text. Every other
     `<` is escaped, so `<需求變更>` and `List<T>` survive. Every `&` that does not start a complete entity is escaped.
   - The list is one exported constant with a comment on adding a tag: `a b blockquote body br center code dd div dl dt em font h1 h2 h3 h4
     h5 h6 head hr html i iframe img li meta ol p pre script small span strong style sub sup table tbody td tfoot th thead title tr u ul`.
   - If `head`, `title`, `style`, `script` or `iframe` has no closing tag, only its opening tag is removed, so the rest of the field survives.
2. **Parse with `DOMParser`** (it runs no script and loads nothing) **into lines of `{ indent, marker, text }`.** Indent and marker are data,
   so no later rule looks for them in text.
   - `br` ends a line. One source line break (LF or CRLF), with the spaces around it, directly after a `br` is ignored.
   - `p div h1`–`h6 ul ol li blockquote pre dl dt dd table tr td th hr` are blocks: each starts on a new line and ends its line. `hr` prints nothing.
   - `li` has the marker `• `, or its number inside `ol`. A line with only a marker counts as empty, so a block inside an item stays
     on the marker's line.
   - A list inside an item is indented by two full-width spaces (U+3000) per level, at the start of a line only.
   - A link gives its text, then the URL in brackets when it is http(s) and differs from the text. The URL is the trimmed `href` attribute,
     never `.href`, so a relative link gives only its text.
   - `head`, `title`, `style`, `script` and `iframe` are dropped with their content. Every other known tag keeps only its text.
   - White space that contains a line break and sits next to a block is ignored. Other line breaks inside text stay.
3. **Join and collapse.** Clean-up removes spaces, tabs and `&nbsp;` at the ends of a line, never an indent (JavaScript's `trim()` would remove U+3000). An item or
   field with only white space, U+3000 included, is empty; an empty item prints nothing. Two or more blank lines become one.

| Input | Output |
|---|---|
| `<ul><li><p>A</p></li></ul>` | `• A` |
| `<ul> <li>A</li> <li>B</li></ul>` | `• A` / `• B` |
| `<ul><li>A<ul><li>B</li></ul></li></ul>` | `• A` / `　　• B` |
| `<ul><li><ul><li>A</li></ul></li></ul>` | `• • A` |
| `A<br>` + line break + `B` | `A` / `B` |
| `A<br><br>B` | `A` / blank / `B` |
| `<p>&nbsp;</p>`, `<li>&nbsp;</li>` | empty |
| `<tr><td>A</td><td>B</td></tr>` without `<table>` | `AB` (known limit) |

Known limits, noted in a comment and not handled: cells without a `<table>` run together; a `<head>` in the middle of a field loses only
its tag, while `title` and `style` inside it are still dropped. If time runs short, the nested indent goes first.

Why this much: on 2026-12-17 nearly half of the courses on sale held HTML tags. Tags stored then: `a b body br div font h3 head html iframe li
meta ol p span strong style sup title ul`.

## Build order

1. Ask the 3 advisors whether they have a CMS account. On 2026-12-17 the owner moved this after the build; it still comes before the
   advisor test, because without an account they cannot use the button.
2. Open the margin test page below in the **real** Chrome and Edge print dialogs, with "Headers and footers" on. If a URL prints or a margin is
   missing, stop and bring the browser print approach back for a decision.
3. Repeat the same check in the real app with an empty sheet that holds only the margin table. The same stop rule applies.
4. Write `htmlToText`, tests first.
5. Build the sheet, the button and the line under it.
6. Run the manual checklist.

On 2026-12-17 the owner decided to merge first and do the checks in the real print dialogs (steps 2, 3 and 6) after it. The stop rules still
apply: if a URL prints or a margin is missing, revert the code merge or bring the approach back for a decision.

Documents go in their own pull request, before the code. The code is one pull request, so reverting its merge removes the feature and
keeps this record. Its `git diff --name-only develop...HEAD` lists only `src/CMS.NG`, `spec/` and `docs/`, and not `package.json`,
`package-lock.json` or `app.routes.ts`.

Updated with the code:

- `spec/course/Course.md`: a PDF section; the "Not in this spec" line no longer names the PDF or the QR code, which is already built.
- `spec/sample1.spec.md`, "Detail — 列印PDF": the 匯出 PDF button, pointing to that section.
- `docs/feature-notes.md`, Course: the pkid 2 limit; the Ctrl+P cost; the read-only SQL that finds stored tags; and what to do when no print dialog
  opens (use desktop Chrome or Edge, try Ctrl+P, then check whether a browser policy turns printing off; trying again is safe because the
  export writes nothing).

## Tests

Every test sets the date with `jasmine.clock().mockDate` and replaces `window.print` with a spy.

- **`htmlToText`:** every rule and table row above, in `ul` and `ol`; a table with `tbody`, each cell on its own line; null, empty and malformed markup; `<BR>`; an
  unfinished known tag; comments and doctype; unclosed `iframe` and `style`; text directly before a list; one item per source line; an `href` with a
  leading space; a relative link; CRLF; `<script>` and `<img onerror>` never run.
- **`courseExportBlock`:** each reason; first and last day on sale.
- **Sheet:** printed fields, order and labels; excluded fields; empty fields (0, blank, empty after conversion); both dates.
- **Title:** set and restored; `beforeprint` twice; `afterprint` alone; destroyed while changed; destroyed while unchanged.
- **Detail page:** a click prints once; not on sale means disabled button and no sheet; exactly one of hint and reason shows; `aria-describedby`
  on the real `<button>` points at it; button, line and sheet agree for one date; load failure shows no button and no sheet.
- **Regression:** the tests in `course-detail.spec.ts` keep their assertions and read only the on-screen cards.

## Manual checklist

Viewing and printing only read, so the normal `CMS` database is fine. **Never edit a course there to make a case.** Find courses with the list
filters. Do not write their names here: this repository is public and some courses are unpublished.

In real Chrome and Edge print dialogs, "Headers and footers" on:

1. A long 課程大綱: no CMS URL, margins on every page, nothing cut off, no blank first or last page, text can be selected and searched.
2. A course with an HTML list: markers and levels are right, no tags.
3. Sidebar open, then collapsed: no round menu button, no left margin, no border on the QR code.
4. "Background graphics" on: the page stays white.
5. Ctrl+P, also with the 異動紀錄 dialog open: the same sheet, without dialog or mask.
6. File name is the CourseId from the button and from Ctrl+P; the page title is back afterwards.
7. The words 「另存為 PDF」 match the dialog in Traditional Chinese.
8. A course not 上架中, one before its dates, one after: disabled button with the right reason; Ctrl+P prints the ordinary page.
9. A course without long text: title block and closing line.
10. A phone reads the QR code from a printed page, and the public page it opens has content.

## Margin test page

Save as `margin-test.html`. It copies the app's nesting on purpose: a flat page does not show the URL fault. Use it again after a
browser or layout change.

```html
<!doctype html>
<html>
<head>
<meta charset="utf-8">
<title>margin test</title>
<style>
  body { margin: 0; background: #f8fafc; }
  main { min-height: 100vh; box-sizing: border-box; padding: 20px 24px; margin-left: 238px; }
  app-course-print-sheet { display: none; }
  @page course-sheet { size: A4; margin: 0; }
  @media print {
    html, body { background: #fff !important; }
    body:has(app-course-print-sheet) { page: course-sheet; }
    body > :not(app-root), aside, .menu-toggle, .card, p-toast { display: none !important; }
    main { min-height: 0 !important; margin: 0 !important; padding: 0 !important; }
    app-course-print-sheet { display: block; }
    table { width: 100%; border-collapse: collapse; }
    thead td, tfoot td { height: 15mm; padding: 0; }
    tbody td { padding: 0 15mm; font-size: 10.5pt; line-height: 1.5; white-space: pre-wrap; }
  }
</style>
</head>
<body>
<app-root><div class="layout"><button class="menu-toggle">x</button><aside>MENU</aside><main><router-outlet></router-outlet>
<app-course-detail><section class="card">INTERNAL</section><app-course-print-sheet><table>
<thead><tr><td></td></tr></thead><tfoot><tr><td></td></tr></tfoot><tbody><tr><td id="text"></td></tr></tbody>
</table></app-course-print-sheet></app-course-detail></main></div><p-toast></p-toast></app-root>
<div>DIALOG</div>
<script>
  document.getElementById('text').textContent =
    Array.from({ length: 110 }, (_, i) => 'LINE' + String(i + 1).padStart(3, '0') + ' 課程內容文字').join('\n');
</script>
</body>
</html>
```

Quick check without a dialog (PowerShell, full paths; use a new empty folder for the profile):

```powershell
& "C:\Program Files\Google\Chrome\Application\chrome.exe" --headless --user-data-dir="C:\temp\print-profile" --print-to-pdf="C:\temp\margin-test.pdf" "file:///C:/temp/margin-test.html"
```

Expected: 3 pages, LINE001 to LINE110, no URL, and no MENU, INTERNAL or DIALOG. Headless Chrome 159 and Edge 159 gave this on
2026-12-17, and the finished sheet passed in the real app, headless, in both. The real dialogs, the suggested file name and a phone scan of
the QR code have not been tested yet.

## Test with advisors

By 2026-12-23, show one course PDF made with this feature, next to the same course's public page, to 3 sales / course advisors. If the
feature is not ready, show a handmade sample on the same date. Ask what the PDF gives a customer that the public link does not,
whether it needs a company name or the advisor's contact, and whether 費用 needs a tax note.

**KILL/CONTINUE:** by 2027-01-08, if none of the 3 advisors has sent the PDF, or asked for one for another course, for a real customer enquiry,
change direction: remove the feature and mark the 列印PDF line in `spec/sample1.spec.md` as dropped. The owner collects the results and asks
everyone who did not send it what stopped them. If none of the 3 had a relevant customer enquiry by that date, the test is extended
once, to 2027-01-22.
