/** One RowAudit row: a change to a record, as GET /api/row-audits returns it. */
export interface RowAuditRecord {
  /** Server local time without an offset, e.g. `2026-06-04T14:30:15`. */
  dateTime: string;
  userName: string;
  /** `Insert`, `Update` or `Delete`. */
  actionType: string;
  /** Insert / Delete: the record's first text column; Update: the changed column names. */
  actionDesc: string | null;
}
