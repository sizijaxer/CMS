# 2. The report key is the one credential that is not a JWT

Status: accepted (agent token usage spec, #19)

## Context

Every API endpoint needs a JWT, which a user gets by signing in with their password and which lasts 24 hours. The token
usage report is sent by a Claude Code `SessionEnd` hook on a developer's machine. No one is there to sign in, and
storing the password for the hook would be worse than any key.

## Decision

Each user may create one personal report key on 我的資料 My Profile. The hook sends it as
`Authorization: ReportKey <key>`.

- The key is 32 random bytes, shown once. Only its SHA-256 is stored; a slow password hash adds nothing for a key this
  random.
- Creating a key replaces the old one at once; the user can also revoke it. Deleting the user deletes the key.
- Only endpoints marked `[Authorize(AuthenticationSchemes = ReportKeyAuthentication.Scheme)]` accept it, and they accept
  nothing else. Every other endpoint still needs a JWT.
- An unknown or revoked key is 401; a key whose user is inactive is 403.

## Consequences

- A leaked key can report usage as its owner until it is replaced or revoked, and nothing more.
- `AuthorizationTests.Endpoints_that_accept_a_report_key_are_listed` names every endpoint that takes the key.
- Key changes and the first use of each day are in RowAudit; the key and its hash never are.
