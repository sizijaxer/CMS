# Branch review compared with the audits

- Date: 2026-12-18
- Branch: `fix-role-id-spelling` at `5b65025`, compared with `origin/HEAD` (`develop`)
- Compared: the `/security-review` of this branch's diff, `docs/security/audit-baseline.md` and
  `docs/security/audit-auth.md`
- No code was changed for this comparison.

## Result

| Group | Count |
|-------|-------|
| Found by both | 0 |
| Found only by the audits | 13 |
| Found only by `/security-review` | 0 |

- `/security-review` reported no vulnerability in the diff.
- 13 of the 21 audit findings cite a line in a file this branch changed. None of the cited lines is a line the
  branch changed, so all 13 were there before the branch.
- No audit finding was missed by the review, and the review found nothing the audits lack.
- No new finding came out of the comparison, so no new ID is assigned. The next free ID is S-22.

## How findings were counted

The branch changes 11 files. An audit finding is counted when any `file:line` it gives is in one of them, including
a line given as supporting evidence. The lines the branch itself changed are:

| File | Lines changed by the branch |
|------|-----------------------------|
| `src/CMS.API/Repositories/AppUserRoles.cs` | 1-23 (new file) |
| `src/CMS.API/Repositories/AppUserRepository.cs` | 171-174 |
| `src/CMS.API/Repositories/AppRoleRepository.cs` | 120-123 |
| `src/CMS.API/Models/AppUserRequest.cs` | 6, 24-30 |
| `src/CMS.API/Models/AppRoleRequest.cs` | 5, 26-32 |
| `src/CMS.API.Tests/AppUsersApiTests.cs`, `AppRolesApiTests.cs` | tests only |
| `CLAUDE.md` | 13-28 |
| `docs/feature-notes.md` | 210-211 |
| `docs/setup-notes.md` | 20-28 |
| `src/CMS.NG/CLAUDE.md` | documentation only |

Not counted, because they cite no changed file: S-06, S-07, S-08, S-09, S-10, S-13, S-17, S-18.

## Found by both

None.

Both sides did look at the one security-relevant change and agree it is sound:

- The review checked `AppUserRoles.InsertAsync` for SQL injection, for assigning a user or role other than the one
  named, and for privilege escalation, and found none.
- `docs/security/audit-auth.md`, under "Checked, no finding", records the same code as correct: role ids are stored
  as `AppRole` spells them, so a differently-cased assignment cannot produce or hide the `Admin` role.

## Found only by the audits

Reasons used below:

- Out of scope: the review covers only what the diff adds. The finding's code is on lines the branch did not change,
  or in files it did not change.
- Excluded by design: the review's rules exclude this kind of finding whatever its location.
- Missed: the review should have reported it. This applies to none.

### Findings whose code is in a changed file

| ID | Severity | Cited in a changed file | Lines changed by the branch? | Why the review did not report it |
|----|----------|-------------------------|------------------------------|----------------------------------|
| S-01 Shared default password | High | `AppUserRepository.cs:93-101`, `:148-159` | No | Out of scope |
| S-19 Nothing keeps at least one Admin | Low | `AppUserRepository.cs:109-144` | No | Out of scope. Also excluded by design: a missing safeguard, not a concrete vulnerability |
| S-20 `PermissionLevel` never enforced | Low | `AppRoleRequest.cs:18-19`; `AppRoleRepository.cs:27`, `:38`, `:70-71`, `:90` | No | Out of scope. Also excluded by design: low impact, no exploit path |

Note on S-19: the branch's commit removes one way to lose the `Admin` role by accident (saving a user with `admin`
used to store a role id the checks did not recognise). It does not add the missing guard, so S-19 stands.

### Findings that cite a changed file only as evidence

For these, the vulnerable code is in files the branch did not touch. The changed file is a document that states the
behaviour.

| ID | Severity | Cited in a changed file | Why the review did not report it |
|----|----------|-------------------------|----------------------------------|
| S-02 Deactivation and role changes not enforced on tokens | High | `docs/feature-notes.md:70` | Out of scope |
| S-03 Business APIs accept any signed-in user | Medium | `docs/setup-notes.md:85-86` | Out of scope |
| S-04 No rate limit or lockout | Medium | `docs/feature-notes.md:71` | Excluded by design: rate limiting is a hard exclusion. Also out of scope |
| S-05 Unsalted SHA-256 passwords | Medium | `docs/feature-notes.md:18` | Out of scope |
| S-11 Swagger is public | Low | `docs/feature-notes.md:69` | Out of scope |
| S-12 Self-reported usage; report key outlives resets | Low | `docs/feature-notes.md:86` | Out of scope |
| S-14 No automated checks on a public repository | Low | `docs/setup-notes.md:56-75` | Out of scope: repository settings, not code in the diff |
| S-15 Default connection string points at real data | Low | `CLAUDE.md:8`; `docs/setup-notes.md:40-54` | Out of scope. Also excluded by design: findings in documentation files are not reported |
| S-16 Changing the default password lifts the forced change | Medium | `docs/feature-notes.md:82-83` | Out of scope |
| S-21 Any 32-byte string accepted as signing key | Low | `docs/feature-notes.md:75`; `docs/setup-notes.md:46-49` | Excluded by design: the cited lines are documentation and test values. Also out of scope |

## Found only by /security-review

None. The review reported no vulnerability.

One observation came up during the review and was left out of its report because it is not a security issue: two
ids in one request that differ only by trailing spaces or character width, such as `Admin` and `Admin `, pass the
de-duplication in `AppUserRepository.cs:174` and `AppRoleRepository.cs:123` and then collide on the primary key of
`AppUserRole`. The audits did not report it either. It is not counted as a finding and gets no ID:

- only an Admin can send the request, and nothing is saved;
- it is not new: before the branch the same two ids collided on the same key, since the key ignores case, trailing
  spaces and width.

How the error reaches the client was not checked.

## What the comparison shows

- The two reviews answer different questions. `/security-review` asks whether this diff adds a vulnerability; the
  audits ask what is wrong in the repository as it stands. On the one place they overlap, they agree.
- A clean `/security-review` says nothing about the 13 findings above. Two of them are High (S-01, S-02), and S-01
  sits in a file this branch edits.
