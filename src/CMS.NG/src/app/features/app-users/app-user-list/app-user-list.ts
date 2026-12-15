import { DatePipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { DrawerModule } from 'primeng/drawer';
import { InputTextModule } from 'primeng/inputtext';
import { SelectModule } from 'primeng/select';
import { TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';
import { Subscription } from 'rxjs';

import { AppRoleLookup, AppUser, AppUserQuery } from '../../../core/models/app-user';
import { AppUserService } from '../../../core/services/app-user.service';
import { LookupService } from '../../../core/services/lookup.service';
import { apiErrorMessage } from '../../../core/utils/api-error.util';
import { loadSession, saveSession } from '../../../core/utils/session-storage.util';

const FILTERS_KEY = 'app-user-list-filters';
const SORT_KEY = 'app-user-list-sort';
const PAGE_KEY = 'app-user-list-page';

const NO_FILTERS: AppUserQuery = { keyword: null, isActive: null, roleId: null };

@Component({
  selector: 'app-app-user-list',
  imports: [
    DatePipe,
    FormsModule,
    RouterLink,
    ButtonModule,
    ConfirmDialogModule,
    DrawerModule,
    SelectModule,
    InputTextModule,
    TableModule,
    TagModule,
  ],
  providers: [ConfirmationService],
  templateUrl: './app-user-list.html',
  styleUrl: './app-user-list.scss',
})
export class AppUserList implements OnInit {
  private readonly service = inject(AppUserService);
  private readonly lookups = inject(LookupService);
  private readonly confirmation = inject(ConfirmationService);
  private readonly messages = inject(MessageService);
  private request?: Subscription;

  protected readonly users = signal<AppUser[]>([]);
  protected readonly roleOptions = signal<AppRoleLookup[]>([]);
  protected readonly activeOptions = [
    { label: '啟用', value: true },
    { label: '停用', value: false },
  ];
  protected readonly loading = signal(false);
  protected readonly deleteTarget = signal<AppUser | null>(null);

  protected readonly filters = signal(loadSession(FILTERS_KEY, NO_FILTERS));
  protected readonly filterCount = computed(
    () => Object.values(this.filters()).filter((value) => value !== null).length,
  );
  protected drawerVisible = false;
  /** What the drawer edits; becomes `filters` on search. */
  protected draft: AppUserQuery = { ...NO_FILTERS };

  protected readonly sort = loadSession(SORT_KEY, { sortField: 'userId', sortOrder: 1 });
  protected readonly page = signal(loadSession(PAGE_KEY, { first: 0, rows: 20 }));

  ngOnInit(): void {
    this.lookups.getAppRoles().subscribe({
      next: (roles) => this.roleOptions.set(roles),
      error: (error) => this.showError('載入角色失敗', error),
    });
    this.load();
  }

  protected load(): void {
    this.request?.unsubscribe();
    this.loading.set(true);
    this.request = this.service.query(this.filters()).subscribe({
      next: (users) => {
        this.users.set(users);
        this.loading.set(false);
        // The remembered page may no longer exist (rows deleted, narrower filter).
        const { first, rows } = this.page();
        if (first > 0 && first >= users.length) {
          this.setPage({ first: Math.max(0, Math.ceil(users.length / rows) - 1) * rows, rows });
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
    this.applyFilters({
      keyword: this.draft.keyword?.trim() || null,
      isActive: this.draft.isActive,
      roleId: this.draft.roleId,
    });
  }

  protected clearFilters(): void {
    this.applyFilters({ ...NO_FILTERS });
  }

  private applyFilters(filters: AppUserQuery): void {
    this.filters.set(filters);
    saveSession(FILTERS_KEY, filters);
    this.setPage({ first: 0, rows: this.page().rows });
    this.drawerVisible = false;
    this.lookups.getAppRoles().subscribe({
      next: (roles) => this.roleOptions.set(roles),
      error: (error) => this.showError('載入角色失敗', error),
    });
    this.load();
  }

  protected setPage({ first, rows }: { first: number; rows: number }): void {
    this.page.set({ first, rows });
    saveSession(PAGE_KEY, { first, rows });
  }

  protected saveSort({ field, order }: { field: string; order: number }): void {
    saveSession(SORT_KEY, { sortField: field, sortOrder: order });
  }

  protected confirmDelete(user: AppUser): void {
    this.deleteTarget.set(user);
    this.confirmation.confirm({
      header: '刪除確認',
      acceptLabel: '刪除',
      rejectLabel: '取消',
      acceptButtonProps: { severity: 'danger' },
      rejectButtonProps: { severity: 'secondary' },
      defaultFocus: 'reject',
      accept: () => this.delete(user),
    });
  }

  private delete(user: AppUser): void {
    this.service.delete(user.userId).subscribe({
      next: () => {
        this.messages.add({ severity: 'success', summary: '已刪除', detail: user.userId });
        this.load();
      },
      error: (error) => this.showError('刪除失敗', error),
    });
  }

  private showError(summary: string, error: unknown): void {
    this.messages.add({ severity: 'error', summary, detail: apiErrorMessage(error), life: 6000 });
  }
}
