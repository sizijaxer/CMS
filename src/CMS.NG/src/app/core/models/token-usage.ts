/** GET /api/token-usages: one user's usage of one model in one project on one Taipei date. */
export interface DailyTokenUsage {
  userId: string;
  /** `yyyy-MM-dd`, in Taipei. */
  usageDate: string;
  project: string;
  model: string;
  inputTokens: number;
  cacheCreationTokens: number;
  cacheReadTokens: number;
  outputTokens: number;
  /** Input, cache write and cache read together. */
  totalInputTokens: number;
  /** The cost of the priced messages; null when none has a price. */
  costUsd: number | null;
  /** True when a message has no price, so `costUsd` is incomplete. */
  hasUnpricedUsage: boolean;
}

/** Both dates are `yyyy-MM-dd` Taipei dates and are included; at most 366 days. */
export interface TokenUsageQuery {
  dateFrom: string;
  dateTo: string;
}
