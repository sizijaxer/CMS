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

import { CourseGroup, CourseGroupQuery } from '../../../core/models/course-group';
import { CourseGroupService } from '../../../core/services/course-group.service';
import { apiErrorMessage } from '../../../core/utils/api-error.util';
import { loadSession, saveSession } from '../../../core/utils/session-storage.util';

const FILTERS_KEY = 'course-group-list-filters';
const SORT_KEY = 'course-group-list-sort';
const PAGE_KEY = 'course-group-list-page';

const NO_FILTERS: CourseGroupQuery = { keyword: null };

@Component({
  selector: 'app-course-group-list',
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
  templateUrl: './course-group-list.html',
  styleUrl: './course-group-list.scss',
})
export class CourseGroupList implements OnInit {
  private readonly service = inject(CourseGroupService);
  private readonly confirmation = inject(ConfirmationService);
  private readonly messages = inject(MessageService);
  private request?: Subscription;

  protected readonly groups = signal<CourseGroup[]>([]);
  protected readonly loading = signal(false);
  protected readonly deleteTarget = signal<CourseGroup | null>(null);

  protected readonly filters = signal(loadSession(FILTERS_KEY, NO_FILTERS));
  protected readonly filterCount = computed(
    () => Object.values(this.filters()).filter((value) => value !== null).length,
  );
  protected drawerVisible = false;
  /** What the drawer edits; becomes `filters` on search. */
  protected draft: CourseGroupQuery = { ...NO_FILTERS };

  protected readonly sort = loadSession(SORT_KEY, { sortField: 'pkid', sortOrder: -1 });
  protected readonly page = signal(loadSession(PAGE_KEY, { first: 0, rows: 20 }));

  ngOnInit(): void {
    this.load();
  }

  protected load(): void {
    this.request?.unsubscribe();
    this.loading.set(true);
    this.request = this.service.query(this.filters()).subscribe({
      next: (groups) => {
        this.groups.set(groups);
        this.loading.set(false);
        // The remembered page may no longer exist (rows deleted, narrower filter).
        const { first, rows } = this.page();
        if (first > 0 && first >= groups.length) {
          this.setPage({ first: Math.max(0, Math.ceil(groups.length / rows) - 1) * rows, rows });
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

  private applyFilters(filters: CourseGroupQuery): void {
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

  protected confirmDelete(group: CourseGroup): void {
    this.deleteTarget.set(group);
    this.confirmation.confirm({
      header: '刪除確認',
      acceptLabel: '刪除',
      rejectLabel: '取消',
      acceptButtonProps: { severity: 'danger' },
      rejectButtonProps: { severity: 'secondary' },
      defaultFocus: 'reject',
      accept: () => this.delete(group),
    });
  }

  private delete(group: CourseGroup): void {
    this.service.delete(group.pkid).subscribe({
      next: () => {
        this.messages.add({ severity: 'success', summary: '已刪除', detail: group.description });
        this.load();
      },
      error: (error) => this.showError('刪除失敗', error),
    });
  }

  private showError(summary: string, error: unknown): void {
    this.messages.add({ severity: 'error', summary, detail: apiErrorMessage(error), life: 6000 });
  }
}
