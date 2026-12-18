# Security audit baseline

- Date: 2026-12-18
- Commit: `5b65025` on `fix-role-id-spelling` (all 98 commits on every local and remote branch were searched for secrets)
- Scope: `src/CMS.API`, `src/CMS.API.Tests`, `src/CMS.NG`, `database/*.sql`, `tools/token-report`, configuration,
  dependency manifests, docs, GitHub repository settings and git history
- Method: code reading, pattern searches, `npm audit`, `dotnet list package --vulnerable`, read-only `gh` queries.
  Nothing was run against the API or any database, and no code was changed. Every finding comes from reading the
  code; none was confirmed by exploiting it.

OWASP categories are from the Top 10:2025.

## Summary

| ID | Severity | Confidence | OWASP 2025 | Finding |
|----|----------|------------|------------|---------|
| S-01 | High | High | A07 Authentication Failures | One shared default password for every new and reset account allows account takeover |
| S-02 | High | High | A01 Broken Access Control | Deactivation and role removal do not take effect for up to 24 h; a removed Admin can restore themselves |
| S-03 | Medium | High | A01 Broken Access Control | Business APIs accept any signed-in user (accepted in ADR 0001) |
| S-04 | Medium | High | A07 Authentication Failures | No rate limit or lockout on password guessing |
| S-05 | Medium | High | A04 Cryptographic Failures | Passwords are stored as unsalted single-round SHA-256 |
| S-06 | Medium | High | A04 Cryptographic Failures | Signing key and default password are plaintext in `SysConfig`; a database reader can forge an Admin token |
| S-07 | Medium | High | A09 Security Logging and Alerting Failures | RowAudit records a display name the user can change, so the audit trail can be forged |
| S-08 | Medium | Medium | A04 Cryptographic Failures | Nothing enforces TLS for the API, the UI or the report hook |
| S-09 | Low | High | A01 Broken Access Control | Any signed-in user can read the change history of any table, including users and roles |
| S-10 | Low | High | A09 Security Logging and Alerting Failures | Logins, failed logins and refused requests are not logged |
| S-11 | Low | High | A02 Security Misconfiguration | Swagger UI and the OpenAPI document are public in every environment |
| S-12 | Low | High | A08 Software or Data Integrity Failures | Token usage is whatever the key holder reports; the first report of a message id wins |
| S-13 | Medium | Medium | A03 Software Supply Chain Failures | Dependencies with known advisories, and a runtime that is probably out of support |
| S-14 | Low | High | A03 Software Supply Chain Failures | Public repository with no CI, no branch protection and Dependabot alerts off |
| S-15 | Low | Medium | A02 Security Misconfiguration | The default connection string points at the database that holds real data |

The project already documents S-02, S-03, S-04, S-05 and S-11 as known behaviour (`docs/feature-notes.md:18`,
`:69-71`, `docs/adr/0001`, `docs/setup-notes.md:85-86`). They are listed because they are still exploitable.

## Findings

### S-01 One shared default password allows account takeover

- Severity: High. Confidence: High.
- OWASP: A07 Authentication Failures.
- Where:
  - `src/CMS.API/Repositories/AppUserRepository.cs:93-101` (create stores the hash of the one default password)
  - `src/CMS.API/Repositories/AppUserRepository.cs:148-159` (reset stores it again)
  - `src/CMS.API/Services/DefaultPasswordProvider.cs:46-53` (one value for everyone, from `SysConfig`)
  - `src/CMS.API/Controllers/AuthController.cs:71-103` (change-password, open to a default-password token)
- Attacker and entry point: anyone who has ever been given the default password, which is every user created
  through the API, current or former. They call `POST /api/auth/login` with a victim's UserId and the default
  password, then `POST /api/auth/change-password`.
- Boundary crossed: from one user's identity to another's. If the victim is an Admin, to full administration.
- Impact: every newly created account, and every account an Admin resets, can be taken over by any other user
  until its owner signs in and changes the password. The attacker then holds the account with a password only they
  know. S-09 tells a non-admin exactly when a reset happened and for which row.
- Controls checked that do not stop it:
  - `PasswordGate` (`src/CMS.API/Services/PasswordGate.cs:50`) limits a default-password token to change-password.
    That is the step the attacker needs.
  - Change-password asks for the current password (`AuthController.cs:85-87`), which is the default one.
  - Login checks `IsActive` (`AuthRepository.cs:29`); new and reset accounts are normally active.
  - There is no per-user one-time password, no expiry of the default state and no lockout (S-04).

### S-02 Deactivation and role removal do not take effect for up to 24 hours

- Severity: High. Confidence: High (also stated in `docs/feature-notes.md:70`).
- OWASP: A01 Broken Access Control.
- Where:
  - `src/CMS.API/Services/AccessTokenService.cs:15` (24-hour lifetime) and `:38-39` (roles written into the token)
  - `src/CMS.API/Services/PasswordGate.cs:43-48` (per-request check compares the password stamp only)
  - `src/CMS.API/Repositories/AuthRepository.cs:46-58` (`GetPasswordStateAsync` ignores `IsActive` and roles)
  - `src/CMS.API/Program.cs:63` (role checks read the token's `role` claim)
  - `src/CMS.API/Controllers/AppUsersController.cs:57-72` (update has no rule about the caller's own row)
- Attacker and entry point: a user whose account was deactivated, or whose Admin role was removed, and who still
  holds a token issued before that. Any API endpoint with `Authorization: Bearer`.
- Boundary crossed: the Admin's decision to remove access; for a former Admin, the Admin role boundary.
- Impact: a deactivated user keeps full use of the business APIs for the rest of the token's 24 hours. A deactivated
  or demoted Admin keeps every Admin API, and can call `PUT /api/app-users` to reactivate their own account and give
  the role back, or create a second Admin account, which makes the removal ineffective.
- Controls checked that do not stop it:
  - Login refuses inactive users (`AuthRepository.cs:29`), but the old token needs no login.
  - Profile, change-password, report key and menu endpoints check `IsActive` in their own SQL; the business and
    Admin controllers do not.
  - A password reset or deleting the user does end the tokens (`PasswordGate.cs:44`). Deactivating or editing
    roles does not, and nothing in the UI or API does a reset as part of them.
  - There is no token revocation list and no refresh flow.

### S-03 Business APIs accept any signed-in user

- Severity: Medium. Confidence: High. Accepted risk: `docs/adr/0001-menu-assignments-do-not-restrict-business-apis.md:12-17`.
- OWASP: A01 Broken Access Control.
- Where:
  - `src/CMS.API/Controllers/CoursesController.cs:9-11`, `FeaturedPromoItemsController.cs:10-12`,
    `PartnersController.cs:10`, `CourseGroupsController.cs:10`, `PublishStatusesController.cs:10` (no role attribute)
  - `src/CMS.API/Controllers/LookupsController.cs:32-52` (business lookups)
  - `src/CMS.API/Program.cs:104` (the only rule is "authenticated")
  - `src/CMS.NG/src/app/core/guards/auth.guard.ts:32-47` (the menu check runs in the browser only)
- Attacker and entry point: any signed-in user, including one with no role or an empty menu, calling the API
  directly instead of through the UI.
- Boundary crossed: the menu authorization an Admin configured, which looks like access control.
- Impact: read, create, change and delete courses, partners, course groups, publish statuses and featured promo
  items regardless of the user's roles.
- Controls checked that do not stop it: the Angular guard and the sidebar hide pages but the API never checks menu
  assignments. `AuthorizationTests.Token_for_a_non_admin_role_is_accepted`
  (`src/CMS.API.Tests/AuthorizationTests.cs:168-172`) keeps this behaviour in place.

### S-04 No rate limit or lockout on password guessing

- Severity: Medium. Confidence: High (also stated in `docs/feature-notes.md:71`).
- OWASP: A07 Authentication Failures.
- Where:
  - `src/CMS.API/Controllers/AuthController.cs:22-36` (login)
  - `src/CMS.API/Controllers/AuthController.cs:85-87` (current-password check in change-password)
  - `src/CMS.API/Program.cs:92-104` (no rate limiter in the pipeline)
- Attacker and entry point: anyone who can reach the API, without credentials, on `POST /api/auth/login`.
- Boundary crossed: unauthenticated to authenticated.
- Impact: unlimited online guessing against any UserId. The password rule is 8 characters with 3 of 4 classes
  (`src/CMS.API/Services/PasswordPolicy.cs:16-26`), and the default password of S-01 is one guess. With a stolen
  token, the same applies to the current password in change-password.
- Controls checked that do not stop it: login gives one answer for unknown user, inactive user and wrong password,
  and hashes even for an unknown user (`AuthRepository.cs:23-31`), which hides which UserIds exist but does not slow
  guessing. No counter, delay, lockout or CAPTCHA exists, and failures are not logged (S-10).

### S-05 Passwords are stored as unsalted single-round SHA-256

- Severity: Medium. Confidence: High (also stated in `docs/feature-notes.md:18`).
- OWASP: A04 Cryptographic Failures.
- Where:
  - `src/CMS.API/Services/DefaultPasswordProvider.cs:43-44` (the hash function)
  - `src/CMS.API/Repositories/AuthRepository.cs:25-27` and `src/CMS.API/Controllers/AuthController.cs:85`, `:98`
  - `database/auth.sql:30` (`AppUser.PasswordHash`)
- Attacker and entry point: anyone who can read `AppUser`: a database administrator, a holder of a backup, another
  application or person with access to the same SQL Server database.
- Boundary crossed: from read access to the database to the users' passwords.
- Impact: hashes can be attacked offline at billions of guesses per second and with precomputed tables. Equal
  hashes show which users share a password, and which are still on the default password.
- Controls checked that do not stop it: the hash is never returned by the API (confirmed for the user models and
  queries read), and comparisons are constant-time. Neither helps once the table is read. There is no salt, no
  work factor and no upgrade path on login.

### S-06 Signing key and default password are plaintext in the database

- Severity: Medium. Confidence: High.
- OWASP: A04 Cryptographic Failures.
- Where:
  - `src/CMS.API/Services/SigningKeySource.cs:22-27` (HS256 key read from `SysConfig`, checked for length only)
  - `src/CMS.API/Services/DefaultPasswordProvider.cs:49-53` (default password read from the same row)
  - `src/CMS.API/Program.cs:54-55` (no issuer or audience validation)
- Attacker and entry point: anyone who can read `SysConfig` and `AppUser`, the same group as in S-05. They sign their
  own token and call any API endpoint.
- Boundary crossed: from read access to the database to any user's identity in the application, including Admin,
  with no password and no trace of a login.
- Impact: a forged token with a real `sub`, the `Admin` role and the user's `pwd_time` (also in `AppUser`) passes
  every check. The same row gives the default password of S-01.
- Controls checked that do not stop it:
  - `PasswordGate` needs `sub` and `pwd_time` to match a row; both are readable in the same database.
  - The algorithm is pinned to HS256 and tokens must be signed and unexpired; a forged token meets all three.
  - The key is not in the repository or its history; only a test key is (see "Checked, no finding").
  - Key strength is not checked beyond 32 bytes, and no rotation procedure exists in the repository.

### S-07 RowAudit records a display name the user can change

- Severity: Medium. Confidence: High.
- OWASP: A09 Security Logging and Alerting Failures.
- Where:
  - `src/CMS.API/Services/RowAuditWriter.cs:96-105` (the audited name is the token's `name` claim)
  - `src/CMS.API/Services/AccessTokenService.cs:28` (`name` is `AppUser.UserName` at login)
  - `src/CMS.API/Controllers/AuthController.cs:50-63` and `src/CMS.API/Models/ProfileRequest.cs:14-20`
    (any user sets their own `UserName`; no uniqueness or reserved-name rule)
  - `database/auth.sql:27` (`UserName` has no unique constraint)
- Attacker and entry point: any signed-in user. `PUT /api/auth/profile` with another user's name, or `system`
  (`RowAuditWriter.cs:39`), then a new login, then any change.
- Boundary crossed: the integrity of the audit trail; attribution of changes to a person.
- Impact: changes appear in RowAudit, and in the history shown in the UI, under another person's name or as the
  system. The rename itself is audited on the `AppUser` row, but each forged row gives no hint to look there.
- Controls checked that do not stop it: `sub` (the UserId, which a user cannot change) is used only when the name
  is blank. The name is trimmed and limited to 200 characters, nothing more.

### S-08 Nothing enforces TLS

- Severity: Medium. Confidence: Medium (the deployment, and any TLS-terminating proxy, is not in the repository).
- OWASP: A04 Cryptographic Failures.
- Where:
  - `src/CMS.API/Properties/launchSettings.json:8` (HTTP only) and `src/CMS.API/Program.cs:92-104`
    (no HTTPS redirection, no HSTS)
  - `src/CMS.NG/src/environments/environment.ts:3` (the production build calls an `http://` address)
  - `tools/token-report/install.ps1:123-129` (accepts and suggests an `http://` API address)
  - `src/CMS.API/appsettings.json:3` (`Encrypt=False` to SQL Server)
- Attacker and entry point: someone on the network path between a browser or developer machine and the API.
- Boundary crossed: network confidentiality of credentials.
- Impact: if deployed as configured, passwords at login, 24-hour JWTs and report keys travel in clear text and can
  be captured and replayed.
- Controls checked that do not stop it: the hook enables TLS 1.2 (`tools/token-report/report.ps1:262`) but only
  when the address is `https://`. The interceptor sends the token only to the configured API
  (`src/CMS.NG/src/app/core/interceptors/auth.interceptor.ts:18`), whatever its scheme.

### S-09 Any signed-in user can read the change history of any table

- Severity: Low on its own; it makes S-01 practical. Confidence: High.
- OWASP: A01 Broken Access Control.
- Where:
  - `src/CMS.API/Controllers/RowAuditsController.cs:7-15` (no role; any `tableName`)
  - `src/CMS.API/Repositories/RowAuditRepository.cs:20-25`
  - `src/CMS.API/Services/RowAuditWriter.cs:66-79`, `:115-117` (what the rows contain)
- Attacker and entry point: any signed-in user. `GET /api/row-audits?tableName=AppUser&pkid=N`, walking `pkid`.
- Boundary crossed: the Admin-only boundary around users, roles, menu assignments and report keys.
- Impact: reveals UserIds (the description of an Insert), who administers accounts, and when a password was reset
  (an Update listing `PasswordHash,PasswordUpdatedTime`), which is the moment the account has the default password.
  The same works for `AppRole`, `AppRoleMenuItem` and `AppUserReportKey`.
- Controls checked that do not stop it: the user and role APIs and lookups are Admin only, but this endpoint is
  not. Values of changed columns are not stored, so no hash or key leaks; names and timing do.

### S-10 Authentication events are not logged

- Severity: Low. Confidence: High.
- OWASP: A09 Security Logging and Alerting Failures.
- Where:
  - `src/CMS.API/Controllers/AuthController.cs:31-35` (no log on success or failure)
  - `src/CMS.API/Services/ReportKeyAuthentication.cs:38-45` (failures go to the framework's logger only)
  - `src/CMS.API/appsettings.json:8` (`Microsoft.AspNetCore` at Warning hides the framework's Information-level
    authentication messages)
- Attacker and entry point: whoever exploits S-01, S-04 or S-06.
- Boundary crossed: none directly; detection and investigation.
- Impact: password guessing, a takeover through the default password, or use of a forged token leaves no record:
  no successful-login entry, no failure count, no source address. RowAudit covers data changes only.
- Controls checked that do not stop it: the only application log call is a configuration warning
  (`src/CMS.API/Services/DefaultPasswordProvider.cs:34`). Unhandled exceptions are logged by the exception handler.

### S-11 Swagger is public in every environment

- Severity: Low. Confidence: High (also stated in `docs/feature-notes.md:69`).
- OWASP: A02 Security Misconfiguration.
- Where: `src/CMS.API/Program.cs:96-97`; kept by `src/CMS.API.Tests/AuthorizationTests.cs:233-235`.
- Attacker and entry point: anyone who can reach the API, on `/swagger`.
- Boundary crossed: unauthenticated access to the full description of the API.
- Impact: every route, parameter and model is listed for an unauthenticated visitor, with a ready client for S-04.
  Since the repository is public (S-14) the extra exposure is small.
- Controls checked that do not stop it: there is no environment check around the two calls, and the middleware runs
  before authentication.

### S-12 Token usage is self-reported

- Severity: Low. Confidence: High.
- OWASP: A08 Software or Data Integrity Failures.
- Where:
  - `src/CMS.API/Repositories/TokenUsageReportRepository.cs:66-85` (a stored `MessageId` is never replaced; the id is
    unique across all users)
  - `src/CMS.API/Services/TokenUsageReportRules.cs:62-68` (counts may be 0)
  - `docs/feature-notes.md:86` (a key outlives a password reset)
- Attacker and entry point: a holder of a report key, their own or a stolen one, on `POST /api/token-usages`.
- Boundary crossed: the integrity of the usage and cost figures Admins see.
- Impact: a user can report invented usage, or report a real message id first with small counts so the true figures
  are skipped. A stolen key keeps working after its owner's password is reset, until the owner revokes it or the
  account is deactivated or deleted. Knowing another user's message id would let one hide that message, but the ids
  are not guessable.
- Controls checked that do not stop it: the report is validated for shape, range and age; the user comes from the
  key, not the body; the key is 32 random bytes and only its hash is stored. None of these checks the figures.

### S-13 Dependencies with known advisories

- Severity: Medium. Confidence: Medium (whether the vulnerable code is reachable was not assessed).
- OWASP: A03 Software Supply Chain Failures.
- Where:
  - `src/CMS.API/CMS.API.csproj:11` : `Microsoft.Bcl.Cryptography` 10.0.2 is resolved transitively through
    `Microsoft.IdentityModel.*` 8.19.2 and is flagged High, advisory `GHSA-jhxf-6qff-p2jg`
    (`dotnet list package --vulnerable --include-transitive`). The same applies to `src/CMS.API.Tests`.
  - `src/CMS.NG/package.json:42-43`, `:48` : `npm audit` reports 21 advisories (2 critical, 1 high, 18 moderate),
    all in development dependencies: `@angular/build` through `vite` 7.x (remote code execution on a
    network-exposed dev server), `tar`, `karma` and the `@angular/cli` chain. `npm audit --omit=dev` reports none.
  - `src/CMS.API/CMS.API.csproj:4` : `net9.0`. .NET 9 is a short-term release whose support, to my knowledge, ended
    in November 2026. Check Microsoft's support policy before relying on this.
- Attacker and entry point: for the NuGet package, whoever can reach the code path the advisory describes, through
  token handling. For the npm packages, someone on the developer's network while `ng serve` is exposed beyond
  localhost, or a malicious package archive during install.
- Boundary crossed: third-party code inside the API process and the build machine.
- Impact: not established for this application; the advisories are rated High and Critical by their publishers.
- Controls checked that do not stop it: `package-lock.json` pins versions, and `ng serve` binds to localhost by
  default. Nothing in the repository or its GitHub settings reports new advisories (S-14).

### S-14 No automated checks on a public repository

- Severity: Low. Confidence: High.
- OWASP: A03 Software Supply Chain Failures.
- Where (GitHub settings of `sizijaxer/CMS`, read with `gh` on the audit date):
  - visibility is public
  - no `.github` directory and 0 workflows: no build, test, dependency or code scan runs on a push or pull request
  - `develop` (default branch) has no branch protection
  - Dependabot alerts and security updates are disabled
  - secret scanning and push protection are enabled
  - `src/CMS.API.Tests/CMS.API.Tests.csproj` requests `Microsoft.AspNetCore.Mvc.Testing` as `9.0.*`, a floating version
- Attacker and entry point: someone with a contributor's stolen credentials, or a compromised dependency.
- Boundary crossed: the integrity of the default branch.
- Impact: a change can reach `develop` without review or tests, and new advisories in dependencies go unnoticed.
  Because the repository is public, this report, the documented weaknesses and the schema are readable by anyone.
- Controls checked that do not stop it: the SonarQube scan in `docs/setup-notes.md:56-75` is run by hand.
  `AuthorizationTests` would catch a missing authorization rule, but only when someone runs the tests.

### S-15 The default connection string points at the real data

- Severity: Low. Confidence: Medium (what the real data includes is not in the repository).
- OWASP: A02 Security Misconfiguration.
- Where: `src/CMS.API/appsettings.json:3`; `src/CMS.API/appsettings.Development.json` has no override;
  `CLAUDE.md:8` states that this database holds real data.
- Attacker and entry point: no outside attacker; any developer, script or coding agent that runs the API from the
  repository with its defaults.
- Boundary crossed: development work to real data.
- Impact: `dotnet run` and every manual check write to real data with the developer's Windows identity, and the
  real password hashes and signing key (S-05, S-06) sit on a development machine.
- Controls checked that do not stop it: the rule is in `CLAUDE.md` and the scratch-database steps are in
  `docs/setup-notes.md:40-54`; both depend on being read. The tests use their own throwaway database.

## Checked, no finding

- SQL injection: every query read uses Dapper parameters. The interpolated SQL (`AuditSnapshot.cs:23` and the
  `SelectSql`, `ListColumns`, `Joins`, `LookupColumns` strings) takes constants only. LIKE patterns are escaped
  (`SqlHelper.cs:8-11`).
- Cross-site scripting: no `innerHTML`, `bypassSecurityTrust*`, `eval` or `document.write` in `src/CMS.NG/src`.
  Stored HTML in course text is converted to plain text (`html-to-text.util.ts`) and bound as text.
- Open redirect: `returnUrl` is limited to in-app paths (`return-url.util.ts:2-10`).
- Acting as another user: profile, password and report-key endpoints take the user from the token's `sub`.
- Password hash exposure: not selected or returned by the user, lookup or auth models that were read.
- Error leakage: unhandled errors return one fixed message (`UnhandledExceptionHandler.cs`).
- JWT validation: signature required, algorithm pinned to HS256, lifetime checked, one-minute skew.
- Report key: 32 random bytes, SHA-256 stored, accepted only on the one endpoint that names the scheme;
  `config.json` is written with access for the current user only (`install.ps1:101-109`); the log masks the key.
- CORS: loopback origins only, no credentials mode; tokens are sent in a header, not a cookie, so CSRF does not apply.
- Secrets in git history: all 98 commits on all branches were searched for credential assignments, connection
  strings, private keys, JWTs and common token formats. The only matches are test values in
  `src/CMS.API.Tests` (`CmsApiFixture.cs:155` and the test classes) and their mention in `docs/feature-notes.md:24`,
  `:75` and `spec/auth/AppUser.md:299`. No production secret was found. One file was deleted in history
  (`src/CMS.API/Models/MenuGroupMoveRequest.cs`), with no secret in it.

## Not assessed

- Dynamic testing: no request was sent to a running API and no finding was exploited. Chains such as S-01 with S-09
  are reasoned from the code.
- The `CMS` database itself: its contents, the actual signing key's strength, the default password's value, SQL
  Server logins and permissions, backups, other applications that share the database, objects not in
  `database/*.sql`.
- Deployment: hosting, TLS termination, reverse proxy, response headers (CSP, HSTS, frame options), production
  configuration and environment variables, how `apiUrl` is set for release. None of it is in the repository.
- Code read by search only, not line by line: `CourseRepository`, `CourseGroupRepository`, `PartnerRepository`,
  `PublishStatusRepository`, `FeaturedPromoItemRepository`, `MenuGroupRepository`, `MenuAuthorizationRepository`,
  `AppRoleMenuItems`, `MenuOrder`, their controllers and models, and the Angular feature components, templates and
  services apart from the auth, guard, interceptor, storage, return-URL, HTML-to-text and QR code files.
- Test code and spec files, except `AuthorizationTests.cs` and searches for secrets.
- Advisory details and reachability: what `GHSA-jhxf-6qff-p2jg` and the npm advisories affect, and whether this
  code reaches them. The .NET 9 support date was not looked up.
- Integrity of installed packages (`node_modules`, the NuGet cache) beyond the advisory databases.
- GitHub items that need more permission or were out of reach: collaborators and their access, deploy keys,
  webhooks, Actions secrets, forks, and text in issues and pull requests. One `gh` query was refused because the
  token lacked a scope, and was not retried.
- Git data outside reachable history: unreachable objects, reflogs, stashes on other machines, other clones.
- Local ignored directories: `.gstack/`, `.sonarqube/`, `src/CMS.NG/coverage/`, build output.
- The SonarQube server and its results.
- The Pester tests mentioned in `docs/setup-notes.md:16`: none are tracked under `tools/token-report`.
- Denial of service, race conditions and business-logic correctness (menu ordering, slot swaps, cost calculation)
  beyond what the findings mention.
- The public site the QR code links to, and the developer workstation.
