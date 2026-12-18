# TODOS

## Deferred security findings

Deferred on 2026-12-18 from the audits of commit `5b65025`. None has been fixed. Details, evidence and the controls
already checked are in the reports:

- `docs/security/audit-baseline.md` (S-01 to S-15)
- `docs/security/audit-auth.md` (S-01 to S-12 re-checked, S-16 to S-21 new)
- `docs/security/review-branch.md` (which findings touch files changed on `fix-role-id-spelling`)

All findings come from code reading; none was confirmed against a running API. The "to close" text is a suggested
direction, not a decided design.

### High

- [ ] **S-01 One shared default password allows account takeover.** Any user who knows the default password can
      claim a new or reset account before its owner signs in. To close: give each new or reset account its own
      one-time password, or an equivalent that only the owner receives. Fix together with S-16.
- [ ] **S-02 Deactivation and role changes are not enforced on existing tokens.** 69 of 75 JWT actions trust the
      token for up to 24 hours; a deactivated or demoted Admin can restore themselves. To close: check `IsActive` and
      current roles on each request, or end the user's tokens when either changes.

### Medium

- [ ] **S-03 Business APIs accept any signed-in user.** Accepted in ADR 0001; 37 actions. To close: either keep the
      decision and say so here, or replace ADR 0001 with per-endpoint authorization. Decide separately whether
      PublishStatus should be Admin only, as its menu placement suggests.
- [ ] **S-04 No rate limit or lockout on password guessing.** To close: limit failed attempts on login and on the
      current-password check in change-password.
- [ ] **S-05 Passwords are unsalted single-round SHA-256.** To close: move to a salted, slow password hash, with a
      way to upgrade existing hashes at login.
- [ ] **S-06 Signing key and default password are plaintext in `SysConfig`; tokens have no issuer or audience.**
      To close: keep the key outside the application database, and validate `iss` and `aud`.
- [ ] **S-07 RowAudit records a display name the user can change.** To close: record the UserId (the token's `sub`)
      as the actor.
- [ ] **S-08 Nothing enforces TLS.** To close: HTTPS redirection and HSTS on the API, an `https://` `apiUrl` for
      the production build, and refuse `http://` in `tools/token-report/install.ps1` except for localhost.
- [ ] **S-13 Dependencies with known advisories.** `Microsoft.Bcl.Cryptography` 10.0.2 (transitive, High advisory
      `GHSA-jhxf-6qff-p2jg`); 21 npm advisories, all in dev dependencies. To close: update, and confirm the .NET 9
      support date, which the audit did not look up.
- [ ] **S-16 Changing or removing `defaultPassword` lifts the forced change** for accounts still on the old value.
      To close: store "must change password" per user instead of computing it from the current configuration.

### Low

- [ ] **S-09 Any signed-in user can read the change history of any table**, including users and roles. To close:
      limit `GET /api/row-audits` for Admin-only tables to Admins.
- [ ] **S-10 Logins, failed logins and refused requests are not logged.** To close: log them with the user and the
      source address.
- [ ] **S-11 Swagger is public in every environment.** To close: serve it in Development only, or behind
      authentication; update `AuthorizationTests.Swagger_stays_public`.
- [ ] **S-12 Token usage is self-reported, and a report key outlives a password change or reset.** To close: decide
      whether a reset should revoke the key, and whether an Admin needs a way to revoke one.
- [ ] **S-14 Public repository with no CI, no branch protection and Dependabot alerts off.** To close: turn on
      Dependabot alerts, protect `develop`, and run the tests on pull requests.
- [ ] **S-15 The default connection string points at the database that holds real data.** To close: make the
      committed default a development database and supply the real one through configuration.
- [ ] **S-17 Logout only clears the browser; the token stays valid.** Depends on S-02: a server-side way to end
      tokens serves both.
- [ ] **S-18 The 24-hour token is kept in session storage.** No injection flaw was found. To close: shorten the
      token's life or add a content security policy; revisit after S-02 and S-17.
- [ ] **S-19 Nothing keeps at least one Admin.** To close: refuse a change that would leave no active user with
      the `Admin` role, and refuse deleting that role.
- [ ] **S-20 `PermissionLevel` is stored and editable but never enforced.** To close: remove it from the role form,
      or state on the form that it does not restrict access.
- [ ] **S-21 Any 32-byte string is accepted as the signing key, including the published test key.** To close:
      refuse the test fixture's values outside tests, and change `docs/setup-notes.md` so scratch databases get
      their own key.

### Not assessed

The reports each end with a "Not assessed" section. The largest gaps: no dynamic testing, the real `SysConfig`
values, the deployment, and the business repositories and Angular feature components, which were searched but not
read line by line.

## Deferred from /qa of the Course PDF feature

Deferred on 2026-12-18. The QA run found no defect in the feature itself. Report:
`.gstack/qa-reports/qa-report-localhost-4200-2026-12-18.md`.

- [ ] **Two `MenuEditor items` unit tests fail.** `menu-editor.spec.ts:461` finds no `.p-select-filter`
      ("finds icons by name and previews them", "adds an item to the group it was opened from, with trimmed labels").
      Same result in 3 runs of `npx ng test --watch=false --browsers=ChromeHeadless`; not part of the PDF feature.
- [ ] **Course PDF checks that need a real print dialog.** Items 1, 6, 7 and 10 of the manual checklist in
      `docs/designs/course-pdf.md`: headers and footers in Chrome and Edge, the suggested file name, the words
      「另存為 PDF」, and a phone scan of the QR code. Headless Chromium passed the first.
