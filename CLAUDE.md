# CMS

API `src/CMS.API` (.NET 9, Dapper), UI `src/CMS.NG` (Angular 20, PrimeNG 20, Traditional Chinese), existing SQL Server
database. Schema source of truth: `database/*.sql`.

## Always

- `CMS` on `.\SQLEXPRESS` holds real data: never write to it. Use a scratch database (`docs/setup-notes.md`).
- Browse the web with gstack's `/browse` skill, never `mcp__claude-in-chrome__*` tools.

## Read before you start

- API or UI change, plan or review: `src/CMS.API/CLAUDE.md` or `src/CMS.NG/CLAUDE.md` (required rules and checklists).
- New feature: also `spec/code-gen.convention.md`, then copy AppRole.
- Existing feature (AppRole, AppUser, Course, FeaturedPromoItem, Auth, Menu, RowAudit, token usage): its section in
  `docs/feature-notes.md`.
- Commands, ports, package upgrade, test database, SonarQube, what is not implemented: `docs/setup-notes.md`.

## Agent skills

Issue tracker (GitHub Issues, through `gh`), triage labels, domain docs: `docs/agents/`.
