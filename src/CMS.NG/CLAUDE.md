# CMS.NG rules

- Features live in `src/app/features/{table-plural}/`; models, services and utils in `src/app/core/`.
- Routes are lazy-loaded in `app.routes.ts`, as kebab-case plurals; route params bind to component inputs. Menu entries
  are `navGroups` in `app.ts`.
- Show API errors with `apiErrorMessage`.
- `p-confirmDialog` renders message strings as HTML. Use a `#message` template for user data.
- `.page-header`, `.card` and `.field` in `styles.scss` are the shared page layout.
- The sidebar (`app.html`, `app.scss`) follows PrimeNG Ultima (https://ultima.primeng.org), not `spec/ui-sample-*.png`,
  which are style references only: white panel, always-open section headings, round edge button that hides the menu.
- Keep all `@angular/*` packages on one version.
