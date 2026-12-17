/** GET /api/auth/report-key: whether the signed-in user has a report key. Never the key or its hash. */
export interface ReportKeyStatus {
  exists: boolean;
  createdTime: string | null;
  lastUsedTime: string | null;
}

/** POST /api/auth/report-key: the new key, returned this once only. */
export interface CreatedReportKey {
  key: string;
  createdTime: string;
}
