import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { DatePickerModule } from 'primeng/datepicker';
import { SelectButtonModule } from 'primeng/selectbutton';
import { TableModule } from 'primeng/table';
import { Subscription } from 'rxjs';

import { DateInput } from '../../../core/directives/date-input.directive';
import { DailyTokenUsage } from '../../../core/models/token-usage';
import { TokenUsageService } from '../../../core/services/token-usage.service';
import { apiErrorMessage } from '../../../core/utils/api-error.util';
import { addDays, toIsoDate } from '../../../core/utils/date.util';

type Metric = 'cost' | 'tokens';

interface Totals {
  totalInputTokens: number;
  outputTokens: number;
  costUsd: number;
  /** Some usage has no price, so the cost is incomplete. */
  unpriced: boolean;
}

interface Group {
  key: string;
  value: number;
  /** Of the whole range, 0 to 100. */
  percent: number;
}

/** The API's limit (`TokenUsageQuery.MaxDays`): change both together. */
const MAX_DAYS = 366;
const DEFAULT_DAYS = 30;

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const whole = new Intl.NumberFormat('en-US');

/** Days from one local date to another, both included; a daylight saving change does not count. */
function daysInRange(from: Date, to: Date): number {
  const utc = (date: Date) => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  return Math.round((utc(to) - utc(from)) / 86_400_000) + 1;
}

function totalsOf(rows: DailyTokenUsage[]): Totals {
  const totals: Totals = { totalInputTokens: 0, outputTokens: 0, costUsd: 0, unpriced: false };
  for (const row of rows) {
    totals.totalInputTokens += row.totalInputTokens;
    totals.outputTokens += row.outputTokens;
    totals.costUsd += row.costUsd ?? 0;
    totals.unpriced ||= row.hasUnpricedUsage;
  }
  return totals;
}

/**
 * 用量儀表板: Claude Code token usage and cost for a date range, from the Admin query. The cost is what the usage would cost
 * at API prices, not an invoice.
 */
@Component({
  selector: 'app-token-usage-dashboard',
  imports: [
    FormsModule,
    ButtonModule,
    DatePickerModule,
    SelectButtonModule,
    TableModule,
    DateInput,
  ],
  templateUrl: './token-usage-dashboard.html',
  styleUrl: './token-usage-dashboard.scss',
})
export class TokenUsageDashboard implements OnInit {
  private readonly service = inject(TokenUsageService);
  private request?: Subscription;

  protected readonly metricOptions: { label: string; value: Metric }[] = [
    { label: '成本', value: 'cost' },
    { label: 'Tokens', value: 'tokens' },
  ];
  /** What the chart and the breakdowns measure. */
  protected readonly metric = signal<Metric>('cost');

  /** What the pickers edit; becomes `range` once its rows have arrived. */
  protected draft: { dateFrom: Date | null; dateTo: Date | null } = this.defaultRange();
  protected readonly rangeError = signal<string | null>(null);
  protected readonly loading = signal(false);
  protected readonly loadError = signal<string | null>(null);

  /** The range of the rows on screen. */
  protected readonly range = signal<{ from: Date; to: Date } | null>(null);
  protected readonly rows = signal<DailyTokenUsage[]>([]);

  protected readonly totals = computed(() => totalsOf(this.rows()));
  protected readonly userCount = computed(() => new Set(this.rows().map((r) => r.userId)).size);

  /** One bar per date of the range, also for the dates without usage. */
  protected readonly days = computed(() => {
    const range = this.range();
    if (!range) return [];
    const byDate = new Map<string, number>();
    for (const row of this.rows()) {
      byDate.set(row.usageDate, (byDate.get(row.usageDate) ?? 0) + this.valueOf(row));
    }
    const max = Math.max(0, ...byDate.values());
    const days = [];
    for (let date = range.from; date <= range.to; date = addDays(date, 1)) {
      const iso = toIsoDate(date);
      const value = byDate.get(iso) ?? 0;
      days.push({
        date: iso,
        value,
        height: max ? (value / max) * 100 : 0,
        label: `${iso}：${this.format(value)}`,
      });
    }
    return days;
  });
  protected readonly peak = computed(() => Math.max(0, ...this.days().map((day) => day.value)));

  protected readonly breakdowns = computed(() => [
    { title: '使用者', groups: this.groupBy((row) => row.userId) },
    { title: '專案', groups: this.groupBy((row) => row.project) },
    { title: '模型', groups: this.groupBy((row) => row.model) },
  ]);

  ngOnInit(): void {
    this.search();
  }

  protected search(): void {
    const { dateFrom, dateTo } = this.draft;
    if (!dateFrom || !dateTo) {
      this.rangeError.set('請輸入起始日期與結束日期');
    } else if (dateTo < dateFrom) {
      this.rangeError.set('結束日期不可早於起始日期');
    } else if (daysInRange(dateFrom, dateTo) > MAX_DAYS) {
      this.rangeError.set(`日期範圍不可超過 ${MAX_DAYS} 天`);
    } else {
      this.rangeError.set(null);
      this.load(dateFrom, dateTo);
    }
  }

  private load(from: Date, to: Date): void {
    this.request?.unsubscribe();
    this.loading.set(true);
    this.loadError.set(null);
    this.request = this.service
      .query({ dateFrom: toIsoDate(from), dateTo: toIsoDate(to) })
      .subscribe({
        next: (rows) => {
          this.rows.set(rows);
          this.range.set({ from, to });
          this.loading.set(false);
        },
        error: (error) => {
          // Numbers of another range under the new dates would mislead.
          this.rows.set([]);
          this.range.set(null);
          this.loading.set(false);
          this.loadError.set(apiErrorMessage(error));
        },
      });
  }

  protected format(value: number, metric = this.metric()): string {
    return metric === 'cost' ? usd.format(value) : whole.format(value);
  }

  private valueOf(row: DailyTokenUsage): number {
    return this.metric() === 'cost' ? (row.costUsd ?? 0) : row.totalInputTokens + row.outputTokens;
  }

  /** Largest first; equal ones by name. */
  private groupBy(keyOf: (row: DailyTokenUsage) => string): Group[] {
    const values = new Map<string, number>();
    let total = 0;
    for (const row of this.rows()) {
      const value = this.valueOf(row);
      values.set(keyOf(row), (values.get(keyOf(row)) ?? 0) + value);
      total += value;
    }
    return [...values]
      .map(([key, value]) => ({ key, value, percent: total ? (value / total) * 100 : 0 }))
      .sort((a, b) => b.value - a.value || a.key.localeCompare(b.key));
  }

  private defaultRange(): { dateFrom: Date; dateTo: Date } {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    return { dateFrom: addDays(today, 1 - DEFAULT_DAYS), dateTo: today };
  }
}
