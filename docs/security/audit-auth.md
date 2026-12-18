# Authentication and authorization audit

- Date: 2026-12-18
- Commit: `5b65025` on `fix-role-id-spelling`
- Scope: login, JWT issuing and validation, the report key, token storage in the browser, logout, and the access rule
  on each of the 77 controller actions
- Baseline: `docs/security/audit-baseline.md`. Findings confirmed again keep their ID; new ones start at S-16.
- Method: code reading only. Nothing was run against the API or any database, no finding was exploited, and no code
  was changed.

OWASP categories are from the Top 10:2025.

## Summary

| ID | Status | Severity | Confidence | OWASP 2025 | Finding |
|----|--------|----------|------------|------------|---------|
| S-01 | Confirmed | High | High | A07 Authentication Failures | One shared default password allows account takeover |
| S-02 | Confirmed, widened | High | High | A01 Broken Access Control | 69 of 75 JWT-protected actions never re-check the user's state or roles |
| S-03 | Confirmed, all siblings listed | Medium | High | A01 Broken Access Control | 37 business actions accept any signed-in user |
| S-04 | Confirmed | Medium | High | A07 Authentication Failures | No rate limit or lockout on password guessing |
| S-05 | Confirmed | Medium | High | A04 Cryptographic Failures | Unsalted single-round SHA-256 passwords |
| S-06 | Confirmed | Medium | High | A04 Cryptographic Failures | Signing key in plaintext in the database; no issuer or audience |
| S-07 | Confirmed | Medium | High | A09 Security Logging and Alerting Failures | The audited identity is a name the user can change |
| S-08 | Confirmed | Medium | Medium | A04 Cryptographic Failures | Credentials and tokens are not forced onto TLS |
| S-09 | Confirmed, no sibling | Low | High | A01 Broken Access Control | Row history of Admin-only tables is open to every user |
| S-10 | Confirmed | Low | High | A09 Security Logging and Alerting Failures | No record of logins or refused requests |
| S-11 | Confirmed | Low | High | A02 Security Misconfiguration | Swagger is public |
| S-12 | Confirmed (credential part) | Low | High | A08 Software or Data Integrity Failures | A report key outlives password changes and resets |
| S-16 | New | Medium | High | A07 Authentication Failures | Changing or removing the configured default password lifts the forced change for accounts still using it |
| S-17 | New | Low | High | A07 Authentication Failures | Logout only clears the browser; the token stays valid |
| S-18 | New | Low | High | A07 Authentication Failures | The 24-hour token is kept in session storage |
| S-19 | New | Low | High | A06 Insecure Design | Nothing keeps at least one Admin |
| S-20 | New | Low | High | A06 Insecure Design | `PermissionLevel` is stored and editable but never enforced |
| S-21 | New | Low | Medium | A02 Security Misconfiguration | Any 32-byte string is accepted as the signing key, including the published test key |

S-13, S-14 and S-15 of the baseline are outside this scope and were not looked at again.

## Access rule of every controller action

All controllers are mapped with `RequireAuthorization()` (`src/CMS.API/Program.cs:104`). The table lists what each
action requires beyond that. "State check" says whether the action reads the user's current `IsActive` or roles from
the database, or relies on the token alone (see S-02).

| Controller | Actions | Rule | State check |
|------------|---------|------|-------------|
| `Auth.Login` | 1 | Anonymous (`AuthController.cs:22`) | `IsActive` at login |
| `Auth.Me` | 1 | Any signed-in user | None |
| `Auth.UpdateProfile`, `Auth.ChangePassword` | 2 | Any signed-in user, own row only | `IsActive` |
| `ReportKey` | 3 | Any signed-in user, own key only | `IsActive` |
| `Menu.Get` | 1 | Any signed-in user, own menu | `IsActive` and current roles |
| `RowAudits.Get` | 1 | Any signed-in user, any table (S-09) | None |
| `Courses` | 6 | Any signed-in user (S-03) | None |
| `CourseGroups` | 6 | Any signed-in user (S-03) | None |
| `Partners` | 6 | Any signed-in user (S-03) | None |
| `PublishStatuses` | 6 | Any signed-in user (S-03) | None |
| `FeaturedPromoItems` | 6 | Any signed-in user (S-03) | None |
| `Lookups` business (7) | 7 | Any signed-in user (S-03) | None |
| `Lookups` app-roles, app-users, menu-pages | 3 | `Admin` role | None |
| `AppRoles` | 6 | `Admin` role | None |
| `AppUsers` | 7 | `Admin` role | None |
| `MenuGroups` | 6 | `Admin` role | None |
| `MenuItems` | 5 | `Admin` role | None |
| `MenuAuthorizations` | 2 | `Admin` role | None |
| `TokenUsages.Get` | 1 | `Admin` role | None |
| `TokenUsageReports.Report` | 1 | Report key only | `IsActive` on each request |

Totals: 1 anonymous, 1 report key, 30 Admin, 45 any signed-in user. The Admin list and the anonymous list match
`src/CMS.API.Tests/AuthorizationTests.cs:36-86`. No action was found without a rule, and no Admin-only action was
found reachable by another role. `/swagger` is served by middleware outside this table (S-11).

## Findings confirmed again

### S-01 One shared default password allows account takeover

- Severity: High. Confidence: High.
- OWASP: A07 Authentication Failures.
- Where: `src/CMS.API/Repositories/AppUserRepository.cs:93-101`, `:148-159`;
  `src/CMS.API/Services/DefaultPasswordProvider.cs:46-53`; `src/CMS.API/Controllers/AuthController.cs:71-103`.
- Attacker and entry point: any current or former user, on `POST /api/auth/login` then
  `POST /api/auth/change-password`.
- Boundary crossed: one user's identity to another's, up to Admin.
- Impact: any new or reset account can be claimed before its owner signs in.
- Siblings checked: create and reset are the only two places that set a password hash besides change-password. Both
  use the shared value. There is no other path (no import, no self-registration, no forgotten-password flow).
- Controls checked that do not stop it: `PasswordGate` (`src/CMS.API/Services/PasswordGate.cs:50`) limits the
  default-password token to change-password, which is what the attacker calls. The current password it asks for is
  the default one. See S-16 for how the gate itself can lapse.

### S-02 Deactivation and role changes are not enforced on existing tokens

- Severity: High. Confidence: High (stated in `docs/feature-notes.md:70`).
- OWASP: A01 Broken Access Control.
- Where:
  - `src/CMS.API/Services/AccessTokenService.cs:15`, `:38-39` (24 hours; roles copied into the token at login)
  - `src/CMS.API/Services/PasswordGate.cs:43-48` and `src/CMS.API/Repositories/AuthRepository.cs:46-58`
    (the per-request check reads the password stamp, and neither `IsActive` nor roles)
  - `src/CMS.API/Program.cs:63` (roles come from the token)
- Attacker and entry point: a user deactivated or stripped of a role after their last login, on any endpoint.
- Boundary crossed: the Admin's removal of access; for a former Admin, the Admin role.
- Impact: as in the baseline. A deactivated or demoted Admin can call `PUT /api/app-users`
  (`src/CMS.API/Controllers/AppUsersController.cs:57-72`) or `PUT /api/app-roles` (`AppRolesController.cs:51-66`,
  through `UserIds`) to restore themselves, or `POST /api/app-users` to create another Admin.
- Siblings checked (new in this audit): of the 75 actions that take a JWT, only 6 read the user's current state: profile,
  change-password, the three report-key actions and the menu. The other 69, including all 30 Admin actions, trust
  the token for up to 24 hours. `GET /api/auth/me` also reports the token's roles, not the current ones. The menu
  is the opposite case: `src/CMS.API/Repositories/MenuRepository.cs:21-30` reads roles from the database, so the
  sidebar of a demoted Admin loses the Admin pages while the API still accepts their calls.
- Controls checked that do not stop it: login refuses inactive users (`AuthRepository.cs:29`); a password reset or
  deleting the user ends the tokens (`PasswordGateTests.cs:165`, `:225`), but deactivating or editing roles does
  neither. There is no revocation list.

### S-03 Business actions accept any signed-in user

- Severity: Medium. Confidence: High. Accepted in `docs/adr/0001-menu-assignments-do-not-restrict-business-apis.md`.
- OWASP: A01 Broken Access Control.
- Where: the five business controllers and `LookupsController.cs:32-52`; none carries a role attribute.
- Attacker and entry point: any signed-in user, with any role or none, calling the API directly.
- Boundary crossed: the menu authorization configured by an Admin.
- Impact: full read and write of courses, course groups, partners, publish statuses and featured promo items.
- Siblings checked (new in this audit): all 37 actions, by controller. Each has list, query, get, create, update
  and delete open, with these points:
  - `PublishStatuses` (`PublishStatusesController.cs:13-68`) sits in the 系統管理 Admin group of the starting menu
    and is given to no role but Admin (`database/menu.sql:66`, `:77-82`), yet `MenuPages` does not mark it
    `AdminOnly` (`src/CMS.API/Services/MenuPages.cs:17`) and its API takes any user. Deleting or renaming a status
    changes which courses count as on sale.
  - `FeaturedPromoItems` adds `PUT {id}/slot` (`FeaturedPromoItemsController.cs:65-70`), equally open.
  - `Courses.Delete` and `Partners.Delete` are open; only foreign keys limit them.
  - Lookups for certifications, job categories, training centers and promotions expose tables that have no page.
- Controls checked that do not stop it: the Angular guard (`src/CMS.NG/src/app/core/guards/auth.guard.ts:32-47`)
  and `MenuService` hide pages only; `menu.service.ts:15` says so. `AuthorizationTests.cs:168-172` keeps the API open.

### S-04 No rate limit or lockout on password guessing

- Severity: Medium. Confidence: High (stated in `docs/feature-notes.md:71`).
- OWASP: A07 Authentication Failures.
- Where: `src/CMS.API/Controllers/AuthController.cs:22-36`; `src/CMS.API/Program.cs:92-104`.
- Attacker and entry point: anyone who can reach the API, on `POST /api/auth/login`.
- Boundary crossed: unauthenticated to authenticated.
- Impact: unlimited online guessing; the default password of S-01 is the first guess to try on every account.
- Siblings checked: the current-password check in change-password (`AuthController.cs:85-87`) is equally unlimited
  for whoever holds a token. Report-key guessing is also unlimited but the key is 32 random bytes.
- Controls checked that do not stop it: one answer for every login failure, and a hash computed even for an unknown
  user (`AuthRepository.cs:23-31`), hide which accounts exist but do not slow guessing.

### S-05 Unsalted single-round SHA-256 passwords

- Severity: Medium. Confidence: High.
- OWASP: A04 Cryptographic Failures.
- Where: `src/CMS.API/Services/DefaultPasswordProvider.cs:43-44`; `src/CMS.API/Repositories/AuthRepository.cs:25-27`.
- Attacker and entry point: anyone who can read `AppUser`.
- Boundary crossed: database read access to user passwords.
- Impact: fast offline cracking; equal hashes show shared and default passwords.
- Controls checked that do not stop it: constant-time comparison and keeping the hash out of responses.

### S-06 Signing key in plaintext in the database; no issuer or audience

- Severity: Medium. Confidence: High.
- OWASP: A04 Cryptographic Failures.
- Where: `src/CMS.API/Services/SigningKeySource.cs:22-27`; `src/CMS.API/Program.cs:54-55`.
- Attacker and entry point: anyone who can read `SysConfig` and `AppUser`, signing their own token.
- Boundary crossed: database read access to any identity in the application, including Admin.
- Impact: a forged token with a real `sub`, the `Admin` role and the matching `pwd_time` passes every check.
- JWT validation re-checked in this audit: signature required, algorithm pinned to HS256, lifetime and expiry
  required, one-minute skew, key re-read within one minute of a change (`SysConfigSigningKeyManager.cs:14`), and a
  missing or short key refuses every token. These are sound. What is missing is `iss` and `aud`: a token signed with
  the same secret by anything else that reads this `SysConfig` row would be accepted if it carried the claims.
- Controls checked that do not stop it: `PasswordGate` needs `sub` and `pwd_time`, both readable in the same database.

### S-07 The audited identity is a name the user can change

- Severity: Medium. Confidence: High.
- OWASP: A09 Security Logging and Alerting Failures.
- Where: `src/CMS.API/Services/RowAuditWriter.cs:96-105`; `src/CMS.API/Controllers/AuthController.cs:50-63`;
  `src/CMS.API/Services/AccessTokenService.cs:28`.
- Attacker and entry point: any signed-in user, on `PUT /api/auth/profile`, then a new login.
- Boundary crossed: attribution of changes to a person.
- Impact: changes are recorded under another person's name, or as `system`.
- Siblings checked: the report-key scheme builds its `name` claim from the same column
  (`src/CMS.API/Services/ReportKeyAuthentication.cs:47-49`), so the `LastUsedTime` audit row has the same weakness.
- Controls checked that do not stop it: `sub` is used only when the name is blank.

### S-08 Credentials and tokens are not forced onto TLS

- Severity: Medium. Confidence: Medium (the deployment is not in the repository).
- OWASP: A04 Cryptographic Failures.
- Where: `src/CMS.API/Properties/launchSettings.json:8`; `src/CMS.API/Program.cs:92-104`;
  `src/CMS.NG/src/environments/environment.ts:3`; `tools/token-report/install.ps1:123-129`.
- Attacker and entry point: someone on the network path.
- Boundary crossed: confidentiality of the password, the JWT and the report key in transit.
- Impact: capture and replay; a captured JWT is good for 24 hours and cannot be revoked (S-17).
- Controls checked that do not stop it: the interceptor limits where the token is sent
  (`auth.interceptor.ts:18`) but not the scheme.

### S-09 Row history of Admin-only tables is open to every user

- Severity: Low on its own; it times S-01. Confidence: High.
- OWASP: A01 Broken Access Control.
- Where: `src/CMS.API/Controllers/RowAuditsController.cs:7-15`.
- Attacker and entry point: any signed-in user, on `GET /api/row-audits?tableName=AppUser&pkid=N`.
- Boundary crossed: the Admin role around users, roles, menu assignments and report keys.
- Impact: UserIds, role and menu assignments (`AppRoleMenuItem` rows are described as `role: page`,
  `src/CMS.API/Repositories/AppRoleMenuItems.cs:30`), and the time of each password reset.
- Siblings checked: this is the only action that reads across tables by name. Every other reader of user, role or
  menu data is Admin only, or returns the caller's own data.
- Controls checked that do not stop it: column values are not stored, so no hash or key leaks.

### S-10 No record of logins or refused requests

- Severity: Low. Confidence: High.
- OWASP: A09 Security Logging and Alerting Failures.
- Where: `src/CMS.API/Controllers/AuthController.cs:31-35`; `src/CMS.API/Services/PasswordGate.cs:44-48`, `:50-64`;
  `src/CMS.API/appsettings.json:8`.
- Attacker and entry point: whoever uses S-01, S-02, S-04 or S-06.
- Boundary crossed: none directly; detection.
- Impact: guessing, takeover and use of a stale or forged token leave no trace. `PasswordGate` refusals (401 and 403)
  are not logged either.
- Controls checked that do not stop it: RowAudit covers data changes only.

### S-11 Swagger is public

- Severity: Low. Confidence: High.
- OWASP: A02 Security Misconfiguration.
- Where: `src/CMS.API/Program.cs:96-97`; kept by `src/CMS.API.Tests/AuthorizationTests.cs:233-235`.
- Attacker and entry point: anyone who can reach the API.
- Boundary crossed: unauthenticated access to the API description.
- Impact: the only unauthenticated surface besides login; lists every route and model.
- Controls checked that do not stop it: none applies; it runs before authentication in every environment.

### S-12 A report key outlives password changes and resets

- Severity: Low. Confidence: High (stated in `docs/feature-notes.md:86`).
- OWASP: A08 Software or Data Integrity Failures.
- Where: `src/CMS.API/Services/ReportKeyAuthentication.cs:30-56`; `src/CMS.API/Repositories/ReportKeyRepository.cs:139-148`.
- Attacker and entry point: a holder of a stolen report key, on `POST /api/token-usages`.
- Boundary crossed: the owner's identity, for usage reporting only.
- Impact: a password change or an Admin reset, the usual response to a compromised account, does not end the key.
  Only the owner's revoke or replace, deactivation or deletion does. An Admin has no way to revoke one user's key.
- Scope of the key re-checked: it is accepted on exactly one action (`AuthorizationTests.cs:92-102`), it cannot be
  used where a JWT is expected, and a JWT cannot be used in its place. An inactive owner is refused on every request.
- Controls checked that do not stop it: `PasswordGate` does not run for this scheme, by design.

## New findings

### S-16 Changing the configured default password lifts the forced change

- Severity: Medium. Confidence: High (stated in `docs/feature-notes.md:82-83`).
- OWASP: A07 Authentication Failures.
- Where:
  - `src/CMS.API/Repositories/AuthRepository.cs:49-57` and `src/CMS.API/Services/DefaultPasswordProvider.cs:39-41`
    ("must change" is computed on each request by comparing the stored hash with the hash of the value configured now)
  - `src/CMS.API/Services/DefaultPasswordProvider.cs:29-36` (with no configured value, nobody is asked)
  - `src/CMS.API.Tests/PasswordGateTests.cs:152` (the behaviour is tested)
- Attacker and entry point: anyone who knows the previous default password, on `POST /api/auth/login`.
- Boundary crossed: the rule that a default password is good for nothing but changing it.
- Impact: when an operator changes `defaultPassword`, for example because it leaked, every account still on the old
  value stops being restricted. Those accounts keep a password that everyone knows, and from then on it opens the
  whole API with the account's roles, with no prompt to the owner. Removing the value does the same for all of them.
- Controls checked that do not stop it: there is no per-user "must change" flag in `AppUser`
  (`database/auth.sql:25-36`). Change-password refuses only the current default as a new password
  (`AuthController.cs:92-93`). A warning is logged only when no value is configured.

### S-17 Logout only clears the browser

- Severity: Low. Confidence: High.
- OWASP: A07 Authentication Failures.
- Where:
  - `src/CMS.NG/src/app/core/services/auth.service.ts:112-121` and `src/CMS.NG/src/app/app.html:28`
    (logout clears session storage and navigates; no request is sent)
  - no logout or revoke action exists for a JWT in `src/CMS.API/Controllers`
- Attacker and entry point: someone who obtained a token before the user signed out (S-08, S-18, a copied request),
  on any endpoint.
- Boundary crossed: the end of the user's session.
- Impact: the token keeps working for the rest of its 24 hours. Each tab has its own session storage, so signing out
  in one tab leaves the user's other tabs signed in. The only way for a user to end a token is to change the
  password, and the only way for an Admin is a reset or deleting the user.
- Controls checked that do not stop it: the client drops a token past its `exp`
  (`auth.service.ts:57-62`) and signs out on a 401 (`auth.interceptor.ts:30-33`); both act in the browser only.

### S-18 The 24-hour token is kept in session storage

- Severity: Low. Confidence: High for the fact; the impact needs a script-injection flaw, and none was found.
- OWASP: A07 Authentication Failures.
- Where: `src/CMS.NG/src/app/core/services/auth.service.ts:38`, `:69`, `:95`;
  `src/CMS.NG/src/app/core/utils/session-storage.util.ts:11-13`; `src/CMS.NG/src/index.html:1-13` (no content
  security policy).
- Attacker and entry point: script running in the application's origin: a future injection flaw, a compromised
  dependency, a browser extension.
- Boundary crossed: from code in the page to a credential usable from anywhere.
- Impact: the token can be read and used elsewhere for up to 24 hours, and cannot be revoked (S-17).
- Client checks done in this audit: roles decoded from the token decide display only (`auth.service.ts:47-54`,
  `app-user-form.html:8`); `mustChangePassword` in storage can be edited by the user but the API enforces it;
  storage is cleared at login and logout; the token is attached only to requests under `apiUrl`. No flaw found there.
- Controls checked that do not stop it: session storage ends with the tab, which shortens exposure on a shared
  machine but not against script in the page.

### S-19 Nothing keeps at least one Admin

- Severity: Low. Confidence: High.
- OWASP: A06 Insecure Design.
- Where: `src/CMS.API/Controllers/AppUsersController.cs:57-88` and
  `src/CMS.API/Repositories/AppUserRepository.cs:109-144`; `src/CMS.API/Controllers/AppRolesController.cs:51-82`.
- Attacker and entry point: an Admin, by mistake or on purpose, or someone using S-01 or S-02 against an Admin, on
  `PUT /api/app-users`, `PUT /api/app-roles` or `DELETE /api/app-roles/Admin`.
- Boundary crossed: availability of all role, user and menu management.
- Impact: the last Admin can be deactivated or lose the role, and the `Admin` role can be deleted once it has no
  users. After that no one can manage users or roles through the application; recovery needs direct SQL.
- Controls checked that do not stop it: `MenuPages.IsProtected` (`src/CMS.API/Services/MenuPages.cs:24-27`)
  protects two menu items, not the role or its members. A role with users cannot be deleted, but its users can be
  removed in the same `PUT`.

### S-20 `PermissionLevel` is never enforced

- Severity: Low. Confidence: High.
- OWASP: A06 Insecure Design.
- Where: `src/CMS.API/Models/AppRoleRequest.cs:18-19` (required on every role);
  `src/CMS.API/Repositories/AppRoleRepository.cs:27`, `:38`, `:70-71`, `:90` (stored, returned, filtered);
  `database/auth.sql:12`, `:54`. No authorization code reads it.
- Attacker and entry point: none directly.
- Boundary crossed: the difference between what an Admin believes a role allows and what it does.
- Impact: an Admin can set a low level on a role expecting it to limit access. It limits nothing: the only role the
  API distinguishes is the literal `Admin` (`src/CMS.API/Services/RoleNames.cs:7`).
- Controls checked that do not stop it: none exists; the field is data only.

### S-21 Any 32-byte string is accepted as the signing key

- Severity: Low. Confidence: Medium (depends on how an environment was seeded, which is not in the repository).
- OWASP: A02 Security Misconfiguration.
- Where:
  - `src/CMS.API/Services/SigningKeySource.cs:25-28` (the only check is the byte length)
  - `src/CMS.API.Tests/CmsApiFixture.cs:155` and `docs/feature-notes.md:75` (a test key and default password,
    published in a public repository)
  - `docs/setup-notes.md:46-49` (scratch databases are to be seeded "like `CmsApiFixture.ResetDataAsync`")
- Attacker and entry point: anyone who has read the repository, against an environment seeded from the fixture
  values, signing their own Admin token.
- Boundary crossed: unauthenticated to Admin.
- Impact: such an environment accepts tokens anyone can forge. A human-chosen passphrase of 32 characters is
  accepted in the same way and could be guessed offline from one captured token.
- Controls checked that do not stop it: the length check; nothing compares the key with known values or requires
  randomness. `PasswordGate` needs a real `sub` and `pwd_time`; the fixture's seeded users make those predictable
  too if they were copied.

## Checked, no finding

- Coverage: every controller action has a rule (table above); the one anonymous action is login.
- Acting on another user: profile, change-password and report-key actions take the user from the token's `sub`
  and compare it exactly (`COLLATE Latin1_General_100_BIN2`), so a UserId differing only in case cannot be reached.
- Role matching: the role claim is compared case-sensitively, and `AppUserRoles.InsertAsync` stores role ids as
  `AppRole` spells them, so a differently-cased assignment cannot produce or hide the `Admin` role.
- Menu authorization: Admin-only pages cannot be assigned to another role
  (`MenuAuthorizationRepository.cs:87-90`), and are filtered again when the menu is read (`MenuRepository.cs:36`).
- Login: exact UserId match, inactive users refused, one error for all failures, no account enumeration by response
  or by the work done.
- Change-password: requires the current password, applies the policy, refuses the current default, writes only if
  the stored hash is unchanged, and ends every earlier token.
- Password hash and password: not present in any response model read; the reset action returns no body.
- Redirect after login: `returnUrl` is limited to in-app paths and passed to the Angular router only.
- Scheme separation: a JWT is refused on the report endpoint and a report key is refused everywhere else.

## Not assessed

- Dynamic testing: no request was sent; in particular S-02 and S-16 were not reproduced against a running API,
  though tests in `PasswordGateTests.cs` and `AuthorizationTests.cs` describe the same behaviour.
- The real `SysConfig` values: the signing key's strength, whether the default password has ever been changed
  (which decides whether S-16 has already happened), and who can read the table.
- Other consumers of the same database or signing key; whether any other system issues tokens with it.
- Deployment: TLS, proxy, response headers, how the production `apiUrl` is set.
- Angular code outside authentication: feature components were searched for uses of roles and the token, not read
  line by line. The repositories of the five business controllers were not re-read, since no authorization logic
  lives there.
- Test code beyond `AuthorizationTests.cs` and the test names of `PasswordGateTests.cs`.
- Framework behaviour taken from documentation and not verified here: that `IsInRole` compares ordinally, that
  routing runs before `PasswordGate` so the endpoint metadata is available, and the internals of `JwtBearer` and
  `JsonWebTokenHandler` 9.0.23 / 8.19.2.
- Timing side channels were reasoned about, not measured.
- Denial of service against login (large bodies, hashing cost) and concurrency in change-password and reset.
- S-13, S-14 and S-15 of the baseline, and git history, which the baseline covered.
