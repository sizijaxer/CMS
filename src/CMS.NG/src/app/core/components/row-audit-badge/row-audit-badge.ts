import { DatePipe } from '@angular/common';
import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { Subscription } from 'rxjs';
import { DialogModule } from 'primeng/dialog';
import { TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';

import { RowAuditRecord } from '../../models/row-audit';
import { RowAuditService } from '../../services/row-audit.service';
import { apiErrorMessage } from '../../utils/api-error.util';

/**
 * A page-header badge with a record's latest RowAudit entry; clicking it opens the full history.
 * Use it only for a saved record: `<app-row-audit-badge tableName="Course" [pkid]="course.pkid" />`.
 */
@Component({
  selector: 'app-row-audit-badge',
  imports: [DatePipe, DialogModule, TableModule, TagModule],
  templateUrl: './row-audit-badge.html',
  styleUrl: './row-audit-badge.scss',
})
export class RowAuditBadge {
  private readonly service = inject(RowAuditService);

  /** The database table, as RowAudit.TableName stores it, e.g. `Course`. */
  readonly tableName = input.required<string>();
  readonly pkid = input.required<number>();

  /** Newest first; null until the first answer. */
  protected readonly history = signal<RowAuditRecord[] | null>(null);
  protected readonly latest = computed(() => this.history()?.[0] ?? null);
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly dialogVisible = signal(false);

  private request?: Subscription;

  constructor() {
    effect((onCleanup) => {
      const tableName = this.tableName();
      const pkid = this.pkid();
      untracked(() => this.load(tableName, pkid));
      onCleanup(() => this.request?.unsubscribe());
    });
  }

  /** Opens the history and reloads it, so it includes changes made since the page opened. */
  protected open(): void {
    this.dialogVisible.set(true);
    this.load(this.tableName(), this.pkid());
  }

  protected severity(actionType: string): 'success' | 'info' | 'danger' | 'secondary' {
    switch (actionType) {
      case 'Insert':
        return 'success';
      case 'Update':
        return 'info';
      case 'Delete':
        return 'danger';
      default:
        return 'secondary';
    }
  }

  private load(tableName: string, pkid: number): void {
    this.request?.unsubscribe();
    this.loading.set(true);
    this.request = this.service.history(tableName, pkid).subscribe({
      next: (history) => {
        this.history.set(history);
        this.error.set(null);
        this.loading.set(false);
      },
      error: (error) => {
        this.error.set(apiErrorMessage(error));
        this.loading.set(false);
      },
    });
  }
}
