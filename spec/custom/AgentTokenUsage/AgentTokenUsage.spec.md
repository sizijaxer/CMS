https://github.com/sizijaxer/CMS/issues/19

## Problem Statement

The team uses Claude Code every day on the CMS and other projects, but nobody can see how many tokens it uses or what that costs. The numbers exist only in each developer's local Claude Code transcripts. They are scattered across machines, deleted after a while, and hard to read: a conversation that is resumed or forked is copied into a new transcript, so adding up the files counts the same usage twice. There is no way to see usage per person, per day, per project or per model, or to notice when it jumps.

## Solution

Every time a Claude Code session ends on a developer's machine, a hook reports that session's token usage to the CMS API. The API checks the report and stores it once per assistant message, so a report sent twice, or history copied by a resume, is never counted twice. An Admin can query the usage as one row per user, date (Taipei time), project and model, with tokens in, tokens out and cost in USD.

- **我的資料 My Profile**: a developer creates a personal report key, shown once, and pastes it into the installer.
- **Installer**: sets the hook up for every Claude Code session on that machine.
- **Hook**: reports in the background, keeps reports it could not send, and sends them later. It never slows or breaks Claude Code.
- **Admin query**: daily usage per user, project and model, with cost.

## User Stories

### Setting up

1. As a developer, I want to create a personal report key on 我的資料 My Profile, so that my machine can report my usage without my password.
2. As a developer, I want the key shown only once, when it is created, so that it cannot be read back from the CMS later.
3. As a developer, I want to create a new key that replaces the old one at once, so that I can recover from a leaked or lost key.
4. As a developer, I want to revoke my key, so that a machine I no longer use stops reporting as me.
5. As a developer, I want to see whether I have a key and when it was created and last used, so that I know my reporting works.
6. As a developer, I want one installer that asks for the API address and my key, so that setting up takes one step.
7. As a developer, I want the installer to add the hook for all my Claude Code sessions, not only those in the CMS repository, so that all my usage is counted.
8. As a developer, I want the installer to keep my existing Claude Code settings and hooks, so that it does not break my setup.
9. As a developer, I want running the installer again to leave a single hook, so that I can rerun it to change the address or key.
10. As a developer, I want my key stored where only my Windows account can read it, so that other users of the machine cannot report as me.

### Reporting

11. As a developer, I want my usage reported automatically when a session ends, so that I never have to remember to do it.
12. As a developer, I want the hook never to slow down or block Claude Code from closing, so that reporting costs me nothing.
13. As a developer, I want the hook never to show an error or change Claude Code's behaviour when reporting fails, so that my work is not interrupted.
14. As a developer, I want a report that could not be sent to be kept and sent with a later session, so that an offline API or network loses nothing.
15. As a developer, I want a report the API refused as invalid to be set aside instead of retried forever, so that it does not slow every later session.
16. As a developer, I want sessions that crashed or were closed without a normal end to be reported later, so that their usage is not lost.
17. As a developer, I want usage from subagents counted with the session that started them, so that the session's real cost is reported.
18. As a developer, I want a session that uses several models reported per model, so that each model's usage and price are separate.
19. As a developer, I want a session that runs past midnight split across the two Taipei dates, so that each day's total is right.
20. As a developer, I want the project named from the repository's remote (`owner/repo`), so that the same project has one name on every machine and in every worktree.
21. As a developer working outside a git repository, I want the folder name used as the project, so that the usage is still reported.
22. As a developer, I want no key, prompt text or code from my sessions sent to the CMS, so that only usage numbers leave my machine.

### Correct numbers

23. As a team lead, I want each assistant message counted once however often it is reported, so that a resend never inflates usage.
24. As a team lead, I want history copied into a resumed or forked session counted once, so that resuming a conversation does not double its usage.
25. As a team lead, I want the four kinds of token (input, cache write, cache read, output) kept apart, so that cost is right and the numbers can be explained.
26. As a team lead, I want "tokens in" also available as one total, so that I can read usage at a glance.
27. As a team lead, I want messages that were not real model calls left out, so that they do not distort usage.
28. As a team lead, I want dates in Taipei time worked out by the server, so that a developer's machine settings cannot shift usage to another day.
29. As a team lead, I want the usage to belong to the key's owner, whatever the report says, so that nobody can report usage as someone else.

### Cost

30. As a team lead, I want cost worked out by the server from a price list, so that every report is priced the same way and cannot be faked.
31. As a team lead, I want cost in USD, the currency of Anthropic's prices, so that it matches the price list without conversion.
32. As a team lead, I want the price in effect on the usage date used, so that a later price change does not rewrite past cost.
33. As a team lead, I want usage of a model with no price kept and marked as unpriced, so that usage is not lost when a new model appears.
34. As an operator, I want to add a price and fill in missing cost with SQL, so that new models can be priced without a release.

### Viewing usage

35. As an Admin, I want usage as one row per user, Taipei date, project and model, so that I can see who used what and when.
36. As an Admin, I want to filter by date range, user, project and model, so that I can answer a specific question.
37. As an Admin, I want token totals and total cost on each row, so that I can compare rows directly.
38. As an Admin, I want rows that include unpriced usage marked, so that I know their cost is incomplete.
39. As a non-Admin, I expect to be refused other people's usage, so that usage stays private to Admins.

### Validation and safety

40. As an operator, I want a report with a bad session id, no messages, too many messages, repeated messages, negative counts, dates out of range, or missing or overlong values refused as a whole, so that bad data never gets in.
41. As an operator, I want a refused report to say in Chinese what was wrong, so that a developer can fix their setup.
42. As an operator, I want a wrong or revoked key refused, so that only current keys can report.
43. As an operator, I want an inactive user's key refused, so that someone who has left cannot keep reporting.
44. As an operator, I want the report key accepted only by the report endpoint, so that a leaked key cannot open anything else.
45. As an auditor, I want key creation, replacement and revocation recorded in RowAudit, so that key changes can be traced.
46. As an auditor, I want price changes recorded in RowAudit, so that cost changes can be explained.

### Operations

47. As an operator, I want one script that creates the tables, the daily view and the starting prices, so that rollout is a single step.
48. As an operator, I want the script to be safe to run twice, so that a repeat never changes data.
49. As an operator, I want the starting prices to say where and when they were read, so that they can be checked.

## Implementation Decisions

### Schema

A new schema script joins the existing ones. All objects are new.

| Object | Shape |
|---|---|
| `TokenUsageMessage` | `MessageId` nvarchar(100) PK; `SessionId` uniqueidentifier; `UserId` nvarchar(200) FK to `AppUser`; `Project` nvarchar(200); `Model` nvarchar(100); `UsageTime` datetime2 (UTC); `UsageDate` date (Taipei); `InputTokens`, `CacheCreationTokens`, `CacheReadTokens`, `OutputTokens` bigint; `CostUsd` decimal(18,6) NULL. Index on (`UserId`, `UsageDate`) |
| `vTokenUsageDaily` | Grouped by `UserId`, `UsageDate`, `Project`, `Model`: the four token sums, their input total, the `CostUsd` sum, and whether any message in the group has no cost |
| `ModelPrice` | `pkid` identity; `Model`; `EffectiveDate` date; USD per million tokens for input, cache write, cache read and output. Unique (`Model`, `EffectiveDate`) |
| `AppUserReportKey` | `pkid` identity; `UserId` FK to `AppUser`, unique; `KeyHash`; `CreatedTime`; `LastUsedTime` NULL |

- Usage is stored **one row per assistant message**, keyed by the message id. `/resume` and forks copy the earlier conversation into a new transcript and rewrite its session id on every copied line. The message id is the only key that survives the copy. The requested grain (user + date + project + model) is the view.
- All columns are NOT NULL except where marked.
- The script seeds current prices for current Claude models from Anthropic's published pricing, with the date they were read. Tables are created only if missing; prices are added only when the price table is empty.

### Report key

- 32 random bytes, shown once at creation. Only its SHA-256 hash is stored. A slow password hash is not needed for a key this random.
- At most one key per user. Creating a key replaces any existing one at once. Revoking deletes it.
- The client sends `Authorization: ReportKey <key>`. A separate authentication scheme reads it, and only the report endpoint accepts it; every other endpoint still requires a JWT.
- Unknown or revoked key: 401. Inactive user: 403. This 401 is an authentication failure, not a business error, and the caller is not the web UI, so nobody is signed out.
- The profile endpoints for the key use the signed-in user's JWT and act on that user only. Reads say whether a key exists, with its creation and last-use times; they never return a key or a hash.

### API contracts

| Endpoint | Access | Behaviour |
|---|---|---|
| `POST /api/token-usages` | Report key | Store a session's messages; already-stored messages are skipped |
| `GET /api/token-usages` | Admin (JWT) | Rows of `vTokenUsageDaily` for a date range, with optional user, project and model filters |
| Profile report-key endpoints (read, create or replace, revoke) | Signed-in user (JWT) | Manage the caller's own key |

Report body: session id, project, and up to 5,000 messages, each with message id, model, UTC time and the four token counts.

- The user is the key's owner. The body carries no user id.
- A message id that is already stored is skipped: not replaced, not an error. The response gives the numbers added and skipped.
- The server works out the Taipei date (UTC+8) from the UTC time.
- Cost is computed per message at insert, from the `ModelPrice` row with the latest `EffectiveDate` on or before the usage date. With no such row, `CostUsd` is NULL.
- The whole report is refused with 400 and nothing is written when: the session id is not a GUID; there are no messages or more than 5,000; a message id repeats within the report; a token count is negative; a date is after today or more than 90 days ago, both in Taipei time; or a message id, model or project is missing or too long.
- The Admin query needs a date range of at most 366 days.
- Errors follow the existing conventions: ProblemDetails with a Chinese `detail`, and the generic 500 for anything unexpected.

### RowAudit

- `AppUserReportKey` and `ModelPrice` changes are audited like every other table.
- `TokenUsageMessage` is not audited. It is itself a usage log, only ever inserted into, high in volume, and every row already names its user and time. This exception is recorded as an ADR.

### Hook and installer

Both are Windows PowerShell 5.1 scripts; the whole team uses Windows. They ship in the repository.

- The hook runs on Claude Code's `SessionEnd` event, with a 60-second timeout, from the user-level Claude Code settings, so every project is covered.
- It reads the ending session's transcript and its subagent transcripts. It also reads every transcript changed in the last 7 days, so sessions that ended without the event are reported; the server skips what it already has.
- It reads files line by line and parses only lines that carry usage, because full JSON parsing in PowerShell 5.1 is slow and transcripts reach 11 MB or more.
- A message is written to the transcript several times while it streams. The hook keeps one entry per message id: the one with the largest output count.
- It skips `<synthetic>` entries and entries whose four counts are all 0.
- Project: the `origin` remote of the session's working folder, with https and ssh forms both normalised to lower-case `owner/repo`. With no remote or no repository, the folder name.
- Each report is written to an outbox in the user's profile. Then every outbox report is sent, with a 5-second timeout each. On success the file is deleted. On 400 or 403 it is moved aside and not retried. Anything else keeps it for the next run.
- The hook always exits 0 and writes nothing that Claude Code shows.
- The installer copies the hook into the user's profile and asks for the API address and the key. It saves them in a config file readable only by the current Windows user, and adds the hook to the user-level settings while keeping every other setting. Running it again replaces its own hook entry.

### Frontend

- 我的資料 My Profile gains a report-key section. It shows whether a key exists and when it was created and last used, and has buttons to create or replace the key and to revoke it.
- A new key is shown once, with a copy button and a warning that it will not be shown again. Replacing and revoking ask for confirmation.
- Failures toast with `showApiError`, as elsewhere. Page text is Traditional Chinese.
- There is no usage report page.

### ADRs

`docs/adr/` is created with three records:
- the report key as the one non-JWT credential;
- `TokenUsageMessage` without RowAudit;
- menu assignments not restricting the business APIs (from the dynamic menu spec, #3).

## Testing Decisions

Good tests here check what a caller or user can observe: responses, stored rows, HTTP requests sent, files left behind and visible text. They do not test private functions, SQL text or component internals.

**Seam 1: the HTTP API**, through the existing integration test fixture and its throwaway database. The fixture also runs the new schema script.

- Schema script: objects and starting prices are created; a second run changes nothing.
- Report key: valid, wrong, revoked and inactive-user keys; the key works only on the report endpoint; reads never return a key or hash; RowAudit rows for key changes.
- Report: messages stored; a second identical report adds nothing; a report overlapping an earlier session adds only new messages; UTC to Taipei date across midnight; cost from the price in effect, NULL for unknown models; the user is always the key's owner; each validation rule refuses the whole report.
- View and Admin query: grouping, sums, the unpriced flag, every filter, the range limit, and 403 for non-Admins.
- The authorization tests list the new scheme and endpoints.

Prior art: the AppRole, authorization and RowAudit API tests.

**Seam 2: the hook and installer at their process boundary**, with Pester 3.4 (built into Windows PowerShell 5.1). This is a new seam and the repository's first PowerShell tests.

- Each test runs the real script with the `SessionEnd` JSON on stdin, the user profile pointed at a temporary folder, de-identified sample transcripts, and a local HTTP stub that records requests and returns chosen status codes.
- Hook: repeated lines, subagents, midnight in Taipei, history copied by a resume, synthetic and empty entries, project naming from https, ssh, no remote and no repository, the 7-day sweep, and the outbox after success, 400 or 403, and a network failure. It always exits 0.
- Installer: existing settings and hooks are kept, a rerun leaves one hook, and the config file is readable only by the current user.
- No test covers the parser's internals, so the script can be refactored freely.

**Seam 3: rendered Angular components with HTTP faked** (Karma + Jasmine).

- The profile page's key section: no key, an existing key, creating, the one-time display, replacing and revoking with confirmation, and error toasts.

Prior art: the profile page and AppRole form specs.

## Out of Scope

- A usage report page or charts; only the Admin query endpoint is built.
- A UI for maintaining prices.
- Converting cost to TWD or any other currency.
- macOS and Linux clients.
- Users seeing their own usage.
- Budgets, alerts or limits.
- Several keys per user, or a key per machine.
- Rate limiting the report endpoint.
- Reporting prompt text, tool calls or anything other than token counts.
- Usage of Claude outside Claude Code.

## Further Notes

- Implementation tickets already exist: #12 tables and prices, #13 report key, #14 report endpoint, #15 hook and installer, #16 Admin query, #17 ADRs, #18 release (needs a person). They are sub-issues of this spec.
- Claude Code deletes old transcripts after a while (30 days by default). The 7-day sweep and the outbox cover crashes and outages well inside that window.
- Subscription users do not pay per token. For them the cost is what the usage would cost at API prices, which is still useful for comparison.
