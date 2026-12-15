import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { DatePickerModule } from 'primeng/datepicker';
import { DrawerModule } from 'primeng/drawer';
import { InputTextModule } from 'primeng/inputtext';
import { SelectModule } from 'primeng/select';
import { TableModule } from 'primeng/table';
import { Subscription, forkJoin } from 'rxjs';

import { DateInput } from '../../../core/directives/date-input.directive';
import { CourseListItem, CourseQuery } from '../../../core/models/course';
import { CourseGroupLookup } from '../../../core/models/course-group';
import { PartnerLookup } from '../../../core/models/partner';
import { PublishStatusLookup } from '../../../core/models/publish-status';
import { CourseService } from '../../../core/services/course.service';
import { LookupService } from '../../../core/services/lookup.service';
import { apiErrorMessage } from '../../../core/utils/api-error.util';
import { parseIsoDate, toIsoDate } from '../../../core/utils/date.util';
import { loadSession, saveSession } from '../../../core/utils/session-storage.util';

const FILTERS_KEY = 'course-list-filters';
const SORT_KEY = 'course-list-sort';
const PAGE_KEY = 'course-list-page';

const NO_FILTERS: CourseQuery = {
  keyword: null,
  partnerPkid: null,
  courseGroupPkid: null,
  publishStatusPkid: null,
  scheduleOnFrom: null,
  scheduleOnTo: null,
  scheduleOffFrom: null,
  scheduleOffTo: null,
  canRepeat: null,
};

/** What the drawer edits: the same filters, with the dates as Date objects for the date pickers. */
interface Draft {
  keyword: string | null;
  partnerPkid: number | null;
  courseGroupPkid: number | null;
  publishStatusPkid: number | null;
  scheduleOnFrom: Date | null;
  scheduleOnTo: Date | null;
  scheduleOffFrom: Date | null;
  scheduleOffTo: Date | null;
  canRepeat: boolean | null;
}

const toDraft = (filters: CourseQuery): Draft => ({
  ...filters,
  scheduleOnFrom: parseIsoDate(filters.scheduleOnFrom),
  scheduleOnTo: parseIsoDate(filters.scheduleOnTo),
  scheduleOffFrom: parseIsoDate(filters.scheduleOffFrom),
  scheduleOffTo: parseIsoDate(filters.scheduleOffTo),
});

const isoOrNull = (date: Date | null) => (date ? toIsoDate(date) : null);

@Component({
  selector: 'app-course-list',
  imports: [
    DatePipe,
    DecimalPipe,
    FormsModule,
    RouterLink,
    ButtonModule,
    ConfirmDialogModule,
    DateInput,
    DatePickerModule,
    DrawerModule,
    InputTextModule,
    SelectModule,
    TableModule,
  ],
  providers: [ConfirmationService],
  templateUrl: './course-list.html',
  styleUrl: './course-list.scss',
})
export class CourseList implements OnInit {
  private readonly service = inject(CourseService);
  private readonly lookups = inject(LookupService);
  private readonly confirmation = inject(ConfirmationService);
  private readonly messages = inject(MessageService);
  private request?: Subscription;

  protected readonly courses = signal<CourseListItem[]>([]);
  protected readonly loading = signal(false);
  protected readonly deleteTarget = signal<CourseListItem | null>(null);

  protected readonly partners = signal<PartnerLookup[]>([]);
  protected readonly courseGroups = signal<CourseGroupLookup[]>([]);
  protected readonly publishStatuses = signal<PublishStatusLookup[]>([]);
  protected readonly yesNo = [
    { label: '是', value: true },
    { label: '否', value: false },
  ];

  protected readonly filters = signal<CourseQuery>({
    ...NO_FILTERS,
    ...loadSession<Partial<CourseQuery>>(FILTERS_KEY, {}),
  });
  protected readonly filterCount = computed(
    () => Object.values(this.filters()).filter((value) => value !== null).length,
  );
  protected drawerVisible = false;
  protected draft: Draft = toDraft(NO_FILTERS);

  protected readonly sort = loadSession(SORT_KEY, { sortField: 'displayOrder', sortOrder: 1 });
  protected readonly page = signal(loadSession(PAGE_KEY, { first: 0, rows: 20 }));

  ngOnInit(): void {
    this.load();
    forkJoin({
      partners: this.lookups.getPartners(),
      courseGroups: this.lookups.getCourseGroups(),
      publishStatuses: this.lookups.getPublishStatuses(),
    }).subscribe({
      next: ({ partners, courseGroups, publishStatuses }) => {
        this.partners.set(partners);
        this.courseGroups.set(courseGroups);
        this.publishStatuses.set(publishStatuses);
      },
      error: (error) => this.showError('載入篩選選項失敗', error),
    });
  }

  protected load(): void {
    this.request?.unsubscribe();
    this.loading.set(true);
    this.request = this.service.query(this.filters()).subscribe({
      next: (courses) => {
        this.courses.set(courses);
        this.loading.set(false);
        // The remembered page may no longer exist (rows deleted, narrower filter).
        const { first, rows } = this.page();
        if (first > 0 && first >= courses.length) {
          this.setPage({ first: Math.max(0, Math.ceil(courses.length / rows) - 1) * rows, rows });
        }
      },
      error: (error) => {
        this.loading.set(false);
        this.showError('載入失敗', error);
      },
    });
  }

  protected openFilters(): void {
    this.draft = toDraft(this.filters());
    this.drawerVisible = true;
  }

  protected search(): void {
    const draft = this.draft;
    this.applyFilters({
      keyword: draft.keyword?.trim() || null,
      partnerPkid: draft.partnerPkid,
      courseGroupPkid: draft.courseGroupPkid,
      publishStatusPkid: draft.publishStatusPkid,
      scheduleOnFrom: isoOrNull(draft.scheduleOnFrom),
      scheduleOnTo: isoOrNull(draft.scheduleOnTo),
      scheduleOffFrom: isoOrNull(draft.scheduleOffFrom),
      scheduleOffTo: isoOrNull(draft.scheduleOffTo),
      canRepeat: draft.canRepeat,
    });
  }

  protected clearFilters(): void {
    this.applyFilters({ ...NO_FILTERS });
  }

  private applyFilters(filters: CourseQuery): void {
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

  protected confirmDelete(course: CourseListItem): void {
    this.deleteTarget.set(course);
    this.confirmation.confirm({
      header: '刪除確認',
      acceptLabel: '刪除',
      rejectLabel: '取消',
      acceptButtonProps: { severity: 'danger' },
      rejectButtonProps: { severity: 'secondary' },
      defaultFocus: 'reject',
      accept: () => this.delete(course),
    });
  }

  private delete(course: CourseListItem): void {
    this.service.delete(course.pkid).subscribe({
      next: () => {
        this.messages.add({ severity: 'success', summary: '已刪除', detail: course.title });
        this.load();
      },
      error: (error) => this.showError('刪除失敗', error),
    });
  }

  private showError(summary: string, error: unknown): void {
    this.messages.add({ severity: 'error', summary, detail: apiErrorMessage(error), life: 6000 });
  }
}
