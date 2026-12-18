# CMS.NG rules

- Features live in `src/app/features/{table-plural}/`; models, services and utils in `src/app/core/`.
- Routes are lazy-loaded in `app.routes.ts`, as kebab-case plurals, inside the `authGuard` parent; route params bind
  to component inputs.
- The sidebar is data from `GET /api/menu` (`MenuService`), not frontend code. A page without a menu item opens only
  for an Admin. Changing the sidebar itself: Menu in `docs/feature-notes.md`.
- `authInterceptor` shows the toast for any 5xx and sends a 401 to Login. Pages show their other failures with
  `showApiError` (toast, skips 5xx) or `apiErrorMessage` (inline); validation errors stay on the form.
- Every detail and edit form page has `<app-row-audit-badge tableName="..." [pkid]="..." />` (`RowAuditBadge`) right after
  the `<h1>` in `.page-header` (our toolbar; there is no `p-toolbar`), only once the record is loaded.
- `p-confirmDialog` renders message strings as HTML. Use a `#message` template for user data.
- `.page-header`, `.card` and `.field` in `styles.scss` are the shared page layout.
