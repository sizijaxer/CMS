https://github.com/sizijaxer/CMS/issues/3

## Problem Statement

The CMS sidebar is fixed in the frontend code. Adding, renaming, reordering or regrouping a menu entry needs a code change and a release. Visibility has one rule only: the 系統管理 Admin group is hidden from users without the `Admin` role. An administrator cannot decide which pages each AppRole sees, and a page that is hidden from the sidebar still opens when its URL is typed.

## Solution

The menu moves into the database and is built for the signed-in user from the roles they hold.

- **Sidebar**: each user sees the groups and items assigned to their roles. Pages they are not assigned are blocked by URL too.
- **系統管理 Admin > 選單維護 Menu**: an Admin maintains the menu tree: groups, items, 繁中 and EN labels, page, icon and order.
- **系統管理 Admin > 選單權限 Menu Authorization**: an Admin ticks which items each AppRole can see, in one grid.

Menu assignments control the sidebar and page navigation. They are **not** a data security boundary: they do not restrict the business APIs.

## User Stories

### Sidebar and navigation

1. As a signed-in user, I want the sidebar to show only the items assigned to my roles, so that I see only the pages I work with.
2. As a user with several roles, I want to see every item that any of my roles is assigned, so that one role never takes away what another gives me.
3. As a signed-in user, I want groups with no visible items to be left out, so that I don't see empty headings.
4. As a signed-in user, I want groups and items in the order the Admin set, so that the menu is predictable.
5. As a signed-in user, I want each label to show 繁中 and EN together (`角色 AppRole`), so that the menu reads as it does today.
6. As a signed-in user, I want each item to show its icon, so that I can find it quickly.
7. As a signed-in user, I want the current page highlighted in the sidebar, so that I know where I am.
8. As a signed-in user, I want `/` to open the first item in my menu, so that I land somewhere I am allowed to be.
9. As a signed-in user, I want an assigned page to include its view, add and edit sub-pages, so that I can finish my work there.
10. As a signed-in user, I want a page I am not assigned to send me to my home page with a no-permission message, so that I understand why it did not open.
11. As a user returning through a link after login, I want the same check on that link, so that a saved link behaves like a typed one.
12. As a user with no assigned items, I want a short notice telling me to contact an administrator, so that I am not left with a blank page.
13. As a signed-in user, I want 我的資料 My Profile and logout always available, so that I can manage my account whatever my roles are.
14. As a signed-in user, I want a role or menu change to apply when I next refresh or sign in, so that I need not wait for my token to expire.
15. As a signed-in user, I want an error with a retry button when the menu cannot load, so that I can recover without signing in again.
16. As a signed-in user, I want no pages to open until the menu has loaded, so that a failure never shows me pages I am not allowed to see.
17. As an existing user, I want to see the same pages after the release as before it, so that the change does not interrupt my work.

### Admin access

18. As an Admin, I want to see every menu item whatever is assigned, so that a wrong assignment cannot lock me out.
19. As an Admin, I want to open every page by URL, even one with no menu item, so that I can always reach the menu editor.
20. As an Admin, I want only Admins to be able to change menus and assignments, so that nobody can widen their own access.
21. As an Admin, I want the AppRole and AppUser APIs to require the `Admin` role, so that only Admins manage roles and users.

### Menu editor

22. As an Admin, I want to see the whole menu tree on one page, so that I can judge its structure.
23. As an Admin, I want to add a group with 繁中 and EN labels, so that I can organise related pages.
24. As an Admin, I want to rename a group, so that its heading stays accurate.
25. As an Admin, I want to move a group up or down, so that the important groups come first.
26. As an Admin, I want to delete an empty group, so that the tree stays tidy.
27. As an Admin, I want deleting a group that still has items to be refused with a clear message, so that I don't lose items by accident.
28. As an Admin, I want to add an item with its group, labels, page and icon, so that users can reach a page.
29. As an Admin, I want to choose the page from a list of pages that exist, so that I cannot create a dead link.
30. As an Admin, I want a page that is already in the menu to be refused a second time, so that each page has one place.
31. As an Admin, I want to search icons and see a preview, so that I need not remember icon names.
32. As an Admin, I want to edit an item's labels, page and icon, so that I can correct it.
33. As an Admin, I want to move an item to another group, so that I can reorganise without creating it again.
34. As an Admin, I want to move an item up or down within its group, so that I control the order.
35. As an Admin, I want ordering to work from the keyboard, so that I don't need to drag.
36. As an Admin, I want each action saved at once, so that there is no unsaved tree to lose.
37. As an Admin, I want a confirmation that says role assignments are removed too, before an item is deleted, so that I know the effect.
38. As an Admin, I want the two menu pages' own items protected from deletion and page changes, so that I cannot remove the way back.
39. As an Admin, I want required-field and length errors shown on the form, so that I can fix them before saving.
40. As an Admin, I want the latest change and full history in each edit dialog, so that I can see who changed what.
41. As an Admin, I want my sidebar to update right after I save a menu change, so that I can check the result.

### Menu authorization

42. As an Admin, I want a grid of menu items by AppRole, so that I can compare all roles at once.
43. As an Admin, I want items listed under their groups in menu order, so that the grid matches the sidebar.
44. As an Admin, I want to tick or untick an item for a role, so that I control what that role sees.
45. As an Admin, I want the `Admin` column ticked and locked, so that it is clear Admin always sees everything.
46. As an Admin, I want Admin-only pages locked for other roles, so that I cannot assign a page that would not work for them.
47. As an Admin, I want one Save button for all my changes, so that I can review them first.
48. As an Admin, I want only the boxes I changed to be saved, so that I don't undo another Admin's work.
49. As an Admin, I want all my changes to be saved or none, so that a failure never leaves half of them in place.
50. As an Admin, I want new items and new roles to start with nothing assigned, so that access is always given on purpose.
51. As an auditor, I want every tick and untick recorded with who, when, which role and which page, so that access changes can be traced.

### Operations

52. As an operator, I want one script that creates the tables and starting menu, so that rollout is a single step.
53. As an operator, I want the script to be safe to run twice, so that a repeat never overwrites later edits.
54. As a developer, I want adding a page to the page list to be a documented step, so that new features reach the menu.

## Implementation Decisions

### Schema

A new menu script joins the existing schema scripts. All three tables are new.

| Table | Columns |
|---|---|
| `MenuGroup` | `pkid` int identity PK; `LabelZh` nvarchar(100); `LabelEn` nvarchar(100); `DisplayOrder` int |
| `MenuItem` | `pkid` int identity PK; `MenuGroupPkid` int FK to `MenuGroup`; `LabelZh` nvarchar(100); `LabelEn` nvarchar(100); `Route` nvarchar(200), unique; `Icon` varchar(50); `DisplayOrder` int |
| `AppRoleMenuItem` | `pkid` int identity; `RoleId` nvarchar(200) FK to `AppRole`; `MenuItemPkid` int FK to `MenuItem`; PK (`RoleId`, `MenuItemPkid`) |

- All columns are NOT NULL. `AppRoleMenuItem` has the same shape as `AppUserRole`.
- The tree has exactly two levels. A group is only a heading; an item always has a page and belongs to one group.
- Rows sort by `DisplayOrder`, then `pkid`.
- The script starts the menu as follows, with today's labels, icons and order for the existing seven items:
  - 系統管理 Admin: 角色 AppRole, 使用者 AppUser, 發布狀態 PublishStatus, 選單維護 Menu, 選單權限 Menu Authorization
  - 課程管理 Course: 合作廠商 Partner, 課程群組 CourseGroup, 課程 Course
  - 首頁 Home: 上稿作業 FeaturedPromoItem
- It assigns the four Course and Home items to every AppRole that exists at that moment, except `Admin`.
- Tables are created only if missing. The starting rows are added only when the menu is empty, so a second run changes nothing.

### Page list

- The API holds one fixed list of pages: route and an Admin-only flag. The editor loads it for its dropdown; the frontend keeps no second copy.
- Admin-only pages: AppRole, AppUser, Menu, Menu Authorization. Every other page, including PublishStatus, can be assigned.
- External URLs and free-text routes are not accepted.
- Adding a page to the app includes adding it to this list. The code generation convention, the `crud` skill and the project notes are updated to say so, in place of the hard-coded sidebar step.

### Access rules

- A user's menu is the union of the items assigned to their roles. There are no deny rules, and `PermissionLevel` plays no part.
- `Admin` gets every item. Its access is a rule, not stored rows.
- The menu is built from the user's roles in the database, not from the token. The API's `Admin` checks still use the token's roles, as the existing Admin-only endpoint does.
- The `Admin` role is required (403 otherwise) for the menu editor, menu authorization, AppRole and AppUser APIs, and for the AppRole, AppUser and menu page lookups.
- Never answer 401 for a business error.

### API contracts

| Endpoint | Access | Behaviour |
|---|---|---|
| `GET /api/menu` | Any signed-in user | Whether the user is an Admin, and their ordered groups with ordered items. Empty groups are left out. An unknown or inactive user gets 404, as on the profile endpoints |
| `GET /api/menu-groups` | Admin | The full tree, empty groups included |
| `GET /api/menu-groups/{pkid}`, `POST`, `PUT`, `DELETE /{pkid}` | Admin | Maintain a group; `PUT` takes the pkid in the body |
| `GET /api/menu-items/{pkid}`, `POST`, `PUT`, `DELETE /{pkid}` | Admin | Maintain an item; `PUT` takes the pkid in the body |
| `PUT /api/menu-groups/{pkid}/move`, `PUT /api/menu-items/{pkid}/move` | Admin | Move one place up or down among its siblings. At the edge, nothing changes |
| `GET /api/menu-authorizations` | Admin | Roles, items by group with their Admin-only flag, and current assignments |
| `PUT /api/menu-authorizations` | Admin | Lists of assignments to add and to remove, applied in one transaction |
| `GET /api/lookups/menu-pages` | Admin | The page list |

- New groups and items go last; an item moved to another group goes last there.
- Labels are trimmed, required and at most 100 characters. The icon must be a PrimeIcons class name.
- A page not on the list is a 400. A page already in the menu is a 409.
- Deleting a group that has items is a 409.
- Deleting an item removes its assignments in the same transaction.
- Deleting or changing the page of the Menu and Menu Authorization items is a 409. Their labels, icon, group and order can change.
- An item that is assigned to roles cannot be changed to an Admin-only page (409).
- Assigning to `Admin`, or assigning an Admin-only page to any role, is a 400. Adding an assignment that exists or removing one that does not changes nothing and is not an error.
- Deleting an AppRole also removes its menu assignments. A role that still has users still cannot be deleted.
- Errors follow the existing conventions: ProblemDetails with a Chinese `detail`, and the generic 500 for anything unexpected.

### RowAudit

- `MenuGroup` and `MenuItem` changes are audited like every other table. A move writes one Update row per row whose order changed.
- `AppRoleMenuItem` is audited too, unlike the existing junction tables: one Insert or Delete row per assignment, including those removed with an item or a role.
- The audit writer gains an optional description, used here so the row names both the role and the page (`User: /courses`). Other callers are unaffected.

### Frontend

- A menu service loads the signed-in user's menu and is the one source for the sidebar, the home redirect and the page check. It loads at sign-in and on refresh, reloads after an Admin saves a menu or assignment change, and is cleared on logout.
- The page check joins the existing sign-in guard and waits for the menu. It compares whole path segments: `/courses` covers `/courses/5/edit` but not `/courses-old`. Admins pass always, and `/profile` is always open.
- A blocked page redirects to `/` with a toast. `/` opens the first item, or the no-pages notice.
- If the menu fails to load, the user stays signed in and sees an error with a retry button. There is no built-in fallback menu.
- The menu editor is one page with add and edit dialogs, up and down buttons, a group dropdown, a page dropdown and a searchable PrimeIcons picker with previews. The edit dialogs carry the RowAudit badge.
- The authorization page is one grid with items as rows under their groups, roles as columns and one Save button. It has no RowAudit badge, since it is not a single record.
- Page text is Traditional Chinese, and the sidebar keeps its current appearance.

### Rollout

- The script must be run on the target database before the new version starts; without the tables the menu cannot load.
- Development and tests use scratch databases only. The operator runs the script on the real database.

## Testing Decisions

Good tests here check what a caller or user can observe: responses, stored rows, visible text and where navigation ends up. They do not check private methods, SQL text or component internals.

**Seam 1: the HTTP API**, through the existing integration test fixture and its throwaway database. The fixture also runs the menu script.

- Menu: union of roles, Admin sees all, empty groups left out, order, and database roles used over token roles.
- Editor: create, update, move (including the edges), validation, duplicate page, delete rules and protected items.
- Authorization: only the sent changes are applied, all or nothing, and refused assignments.
- Access: 403 for non-Admins on every Admin-only endpoint. The existing authorization tests list these endpoints explicitly and are updated.
- RowAudit: rows for each change, assignment descriptions, cascaded removals, and none after a failed change.
- Script: the starting menu and assignments are right, and a second run keeps later edits.

Prior art: the AppRole, FeaturedPromoItem (slot moves), authorization and RowAudit API tests.

**Seam 2: rendered Angular components with the API faked** (Karma + Jasmine).

- Shell and navigation: the real app shell, guard and menu service together, with only HTTP responses faked. Covers sidebar content, home redirect, blocked URLs, sub-pages, the no-pages notice, load failure with retry, and logout.
- Menu editor and authorization pages: rendered with stubbed services, as existing page tests are. Covers the tree, dialogs, form errors, ordering, delete confirmation, locked boxes and sending only changed boxes.

Prior art: the app shell, guard, AppRole form and FeaturedPromoItem list specs. Shell and home redirect specs that expect the hard-coded menu are rewritten.

## Out of Scope

- Restricting the business APIs or lookups by menu assignment.
- More than two menu levels, external links, or one page in several places.
- A language switch for the menu or the rest of the UI.
- An active or hidden switch on groups and items.
- Assigning items to individual users, deny rules, or any use of `PermissionLevel`.
- Pushing menu changes to other users' open sessions.
- Changing token lifetime or revoking tokens. Someone who gains or loses the `Admin` role keeps their old API access until they sign in again or their token expires (24 hours).
- Drag-and-drop ordering.
- Browser end-to-end tests.

## Further Notes

- This work builds on the login, roles and RowAudit work, which must be merged before it.
- The Admin requirement on the AppRole and AppUser APIs comes first, as a separate change, so that it can ship on its own.
- The authorization grid suits a small number of roles. If there are ever more than about ten, choosing one role at a time would work better.

