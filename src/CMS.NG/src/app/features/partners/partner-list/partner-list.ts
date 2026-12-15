import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { DrawerModule } from 'primeng/drawer';
import { InputTextModule } from 'primeng/inputtext';
import { TableModule } from 'primeng/table';
import { Subscription } from 'rxjs';

import { Partner, PartnerQuery } from '../../../core/models/partner';
import { PartnerService } from '../../../core/services/partner.service';
import { apiErrorMessage } from '../../../core/utils/api-error.util';
import { loadSession, saveSession } from '../../../core/utils/session-storage.util';

const FILTERS_KEY = 'partner-list-filters';
const SORT_KEY = 'partner-list-sort';
const PAGE_KEY = 'partner-list-page';

const NO_FILTERS: PartnerQuery = { keyword: null };

@Component({
  selector: 'app-partner-list',
  imports: [
    FormsModule,
    RouterLink,
    ButtonModule,
    ConfirmDialogModule,
    DrawerModule,
    InputTextModule,
    TableModule,
  ],
  providers: [ConfirmationService],
  templateUrl: './partner-list.html',
  styleUrl: './partner-list.scss',
})
export class PartnerList implements OnInit {
  private readonly service = inject(PartnerService);
  private readonly confirmation = inject(ConfirmationService);
  private readonly messages = inject(MessageService);
  private request?: Subscription;

  protected readonly partners = signal<Partner[]>([]);
  protected readonly loading = signal(false);
  protected readonly deleteTarget = signal<Partner | null>(null);

  protected readonly filters = signal(loadSession(FILTERS_KEY, NO_FILTERS));
  protected readonly filterCount = computed(
    () => Object.values(this.filters()).filter((value) => value !== null).length,
  );
  protected drawerVisible = false;
  /** What the drawer edits; becomes `filters` on search. */
  protected draft: PartnerQuery = { ...NO_FILTERS };

  protected readonly sort = loadSession(SORT_KEY, { sortField: 'displayOrder', sortOrder: 1 });
  protected readonly page = signal(loadSession(PAGE_KEY, { first: 0, rows: 20 }));

  ngOnInit(): void {
    this.load();
  }

  protected load(): void {
    this.request?.unsubscribe();
    this.loading.set(true);
    this.request = this.service.query(this.filters()).subscribe({
      next: (partners) => {
        this.partners.set(partners);
        this.loading.set(false);
        // The remembered page may no longer exist (rows deleted, narrower filter).
        const { first, rows } = this.page();
        if (first > 0 && first >= partners.length) {
          this.setPage({ first: Math.max(0, Math.ceil(partners.length / rows) - 1) * rows, rows });
        }
      },
      error: (error) => {
        this.loading.set(false);
        this.showError('載入失敗', error);
      },
    });
  }

  protected openFilters(): void {
    this.draft = { ...this.filters() };
    this.drawerVisible = true;
  }

  protected search(): void {
    this.applyFilters({ keyword: this.draft.keyword?.trim() || null });
  }

  protected clearFilters(): void {
    this.applyFilters({ ...NO_FILTERS });
  }

  private applyFilters(filters: PartnerQuery): void {
    this.filters.set(filters);
    saveSession(FILTERS_KEY, filters);
    this.setPage({ first: 0, rows: this.page().rows });
    this.drawerVisible = false;
    this.load();
  }

  protected setPage({ first, rows }: { first: number; rows: number }): void {
    this.page.set({ first, rows });
    saveSession(PAGE_KEY, { first, rows });
  }

  protected saveSort({ field, order }: { field: string; order: number }): void {
    saveSession(SORT_KEY, { sortField: field, sortOrder: order });
  }

  protected confirmDelete(partner: Partner): void {
    this.deleteTarget.set(partner);
    this.confirmation.confirm({
      header: '刪除確認',
      acceptLabel: '刪除',
      rejectLabel: '取消',
      acceptButtonProps: { severity: 'danger' },
      rejectButtonProps: { severity: 'secondary' },
      defaultFocus: 'reject',
      accept: () => this.delete(partner),
    });
  }

  private delete(partner: Partner): void {
    this.service.delete(partner.pkid).subscribe({
      next: () => {
        this.messages.add({ severity: 'success', summary: '已刪除', detail: partner.name });
        this.load();
      },
      error: (error) => this.showError('刪除失敗', error),
    });
  }

  private showError(summary: string, error: unknown): void {
    this.messages.add({ severity: 'error', summary, detail: apiErrorMessage(error), life: 6000 });
  }
}
