# CMS

.NET 9 + Dapper API (`src/CMS.API`), Angular 20 + PrimeNG 20 UI (`src/CMS.NG`, Traditional Chinese), existing SQL
Server database. Schema source of truth: `database/*.sql`.

## Always

- `CMS` on `.\SQLEXPRESS` holds real data: never write to it. Use a scratch database (`docs/setup-notes.md`).
- No password hash in any API request or response, and no password in any response.
- Every API endpoint needs a JWT, except the token usage report, which takes a report key (`docs/adr/0002`). Never
  answer 401 for a business error: the UI signs out on any 401.
- Browse the web with gstack's `/browse` skill, never `mcp__claude-in-chrome__*` tools.

## Read before you start

- API or UI change, plan or review: `src/CMS.API/CLAUDE.md` or `src/CMS.NG/CLAUDE.md` (required checklists).
- New feature: also `spec/code-gen.convention.md`, then copy AppRole.
- Existing feature (AppRole, AppUser, Course, FeaturedPromoItem, Auth, Menu, RowAudit, token usage): its section in
  `docs/feature-notes.md`.
- Commands, ports, package upgrade, test database, SonarQube, what is not implemented: `docs/setup-notes.md`.

## Agent skills

Issue tracker (GitHub Issues, through `gh`), triage labels, domain docs: `docs/agents/`.
