# 3. Token usage rows are not written to RowAudit

Status: accepted (agent token usage spec, #19)

## Context

Every repository insert, update and delete writes a RowAudit row. `TokenUsageMessage` gets one row per Claude Code
assistant message, which is hundreds to thousands of rows per developer per day.

## Decision

`TokenUsageMessage` writes no RowAudit. It is itself a usage log: rows are only inserted, never updated or deleted by
the API, and each row already holds its user, session and time.

`ModelPrice` and `AppUserReportKey` follow the rule as usual, wherever the API changes them.

## Consequences

- RowAudit does not grow with Claude Code usage.
- Changes made to `TokenUsageMessage` with SQL, such as filling in missing cost, leave no trail. Whoever runs them
  records the reason elsewhere.
