# CMS

.NET 9 + Dapper API (`src/CMS.API`) and Angular 20 + PrimeNG 20 UI (`src/CMS.NG`, Traditional Chinese) over an
existing SQL Server database. `database/*.sql` is the schema source of truth.

## Always

- `CMS` on `.\SQLEXPRESS` holds real data: never write to it. Manual write checks: `docs/setup-notes.md`.
- No password hash in any API request or response, and no password in any response.
- Every API endpoint needs a JWT, except the token usage report, which takes a report key (`docs/adr/0002`). Never
  answer 401 for a business error: the UI signs out on any 401.
- Browse the web with gstack's `/browse` skill, never `mcp__claude-in-chrome__*` tools.

## Read before you start

- Any API or UI change, plans and reviews included: `src/CMS.API/CLAUDE.md` or `src/CMS.NG/CLAUDE.md`, for the
  required row audit and error handling checklists.
- New feature: also `spec/code-gen.convention.md`, then copy AppRole.
- Existing feature (AppRole, AppUser, Course, FeaturedPromoItem, Auth, Menu, RowAudit, token usage): its section in
  `docs/feature-notes.md`.
- Run, build or test commands, ports, package upgrade, test or scratch database, SonarQube, what is not implemented:
  `docs/setup-notes.md`.

## Agent skills

- Issue tracker (GitHub Issues on `sizijaxer/CMS`, through `gh`): `docs/agents/issue-tracker.md`.
- Triage labels: `docs/agents/triage-labels.md`.
- Domain docs (`GLOSSARY.md`, `docs/adr/`): `docs/agents/domain.md`.
