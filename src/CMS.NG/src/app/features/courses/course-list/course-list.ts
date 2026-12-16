import { DatePipe, DecimalPipe, NgTemplateOutlet } from '@angular/common';
import {
  Component,
  ElementRef,
  Injector,
  OnInit,
  afterNextRender,
  computed,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { CheckboxModule } from 'primeng/checkbox';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { DatePickerModule } from 'primeng/datepicker';
import { DrawerModule } from 'primeng/drawer';
import { InputTextModule } from 'primeng/inputtext';
import { SelectModule } from 'primeng/select';
import { TableModule } from 'primeng/table';
import { Subscription, forkJoin, switchMap } from 'rxjs';

import { DateInput } from '../../../core/directives/date-input.directive';
import { Course, CourseListItem, CourseQuery, CourseRequest } from '../../../core/models/course';
import { CourseGroupLookup } from '../../../core/models/course-group';
import { PartnerLookup } from '../../../core/models/partner';
import { PublishStatusLookup } from '../../../core/models/publish-status';
import { CourseService } from '../../../core/services/course.service';
import { LookupService } from '../../../core/services/lookup.service';
import { apiErrorMessage } from '../../../core/utils/api-error.util';
import { parseIsoDate, toIsoDate } from '../../../core/utils/date.util';
import { loadSession, saveSession } from '../../../core/utils/session-storage.util';
import { varcharBytes } from '../../../core/utils/varchar.util';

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

/** The columns that can be edited in place. 主代碼, 簡介代碼, 原廠 and 課程群組 cannot. */
type EditableField =
  | 'displayOrder'
  | 'prodCourseId'
  | 'title'
  | 'publishStatus'
  | 'scheduleOn'
  | 'scheduleOff'
  | 'hour'
  | 'listPrice'
  | 'learningCredit'
  | 'canRepeat';

/** What an editor holds: text, a number (null when empty or not a number), a date, a pkid or a flag. */
type DraftValue = string | number | Date | boolean | null;

/** Number columns: label, range and decimals allowed, the limits of `CourseRequest`. */
const NUMBERS = {
  displayOrder: { label: '顯示順序', min: -2147483648, max: 2147483647, decimals: 0 },
  hour: { label: '時數', min: 0, max: 32767, decimals: 0 },
  listPrice: { label: '定價', min: 0, max: 999999999, decimals: 0 },
  learningCredit: { label: '點數', min: 0, max: 99999999.9, decimals: 1 },
} as const;

/** Returns why the value cannot be saved, or null. `course` supplies the other date. */
function validate(field: EditableField, value: DraftValue, course: CourseListItem): string | null {
  switch (field) {
    case 'title': {
      const text = String(value ?? '').trim();
      if (!text) return '課程名稱為必填';
      return text.length > 200 ? '課程名稱不可超過 200 字' : null;
    }
    case 'prodCourseId': {
      const text = String(value ?? '').trim();
      if (!text) return '科目代碼為必填';
      return varcharBytes(text) > 50 ? '科目代碼不可超過 50 位元組（中文字算 2 位元組）' : null;
    }
    case 'publishStatus':
      return value === null ? '上架狀態為必填' : null;
    case 'scheduleOn':
    case 'scheduleOff': {
      const label = field === 'scheduleOn' ? '上架日期' : '下架日期';
      if (!(value instanceof Date) || isNaN(value.getTime())) return `請輸入有效的${label}`;
      const iso = toIsoDate(value);
      if (field === 'scheduleOn' && iso > course.scheduleOff) return '上架日期不可晚於下架日期';
      if (field === 'scheduleOff' && iso < course.scheduleOn) return '下架日期不可早於上架日期';
      return null;
    }
    case 'canRepeat':
      return null;
    default: {
      const { label, min, max, decimals } = NUMBERS[field];
      if (typeof value !== 'number' || !Number.isFinite(value)) return `${label}須為數字`;
      if (value < 0 && min === 0) return `${label}不可為負數`;
      const scaled = value * 10 ** decimals;
      if (Math.abs(scaled - Math.round(scaled)) > 1e-6) {
        return decimals ? `${label}最多 ${decimals} 位小數` : `${label}須為整數`;
      }
      return value < min || value > max ? `${label}須介於 ${min} 到 ${max}` : null;
    }
  }
}

/** The update request for a course as `GET /api/courses/{id}` returned it. */
function toRequest(course: Course): CourseRequest {
  return {
    pkid: course.pkid,
    title: course.title,
    officialTitle: course.officialTitle,
    courseId: course.courseId.trim(), // the API compares it with the stored code, trimmed
    prodCourseId: course.prodCourseId,
    friendlyUrl: course.friendlyUrl,
    displayOrder: course.displayOrder,
    partnerPkid: course.partner.pkid,
    courseGroupPkid: course.courseGroup?.pkid ?? null,
    publishStatusPkid: course.publishStatus.pkid,
    scheduleOn: course.scheduleOn,
    scheduleOff: course.scheduleOff,
    hour: course.hour,
    listPrice: course.listPrice,
    learningCredit: course.learningCredit,
    canRepeat: course.canRepeat,
    material: course.material,
    objective: course.objective,
    target: course.target,
    prerequisites: course.prerequisites,
    outline: course.outline,
    towardCertOrExam: course.towardCertOrExam,
    note: course.note,
    otherInfo: course.otherInfo,
    certificationPkids: course.certifications.map((item) => item.pkid),
    jobCategoryPkids: course.jobCategories.map((item) => item.pkid),
  };
}

@Component({
  selector: 'app-course-list',
  imports: [
    DatePipe,
    DecimalPipe,
    NgTemplateOutlet,
    FormsModule,
    RouterLink,
    ButtonModule,
    CheckboxModule,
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
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private request?: Subscription;

  protected readonly courses = signal<CourseListItem[]>([]);
  protected readonly loading = signal(false);
  protected readonly deleteTarget = signal<CourseListItem | null>(null);

  /** The cell being edited in place; one at a time. */
  protected readonly editing = signal<{ pkid: number; field: EditableField } | null>(null);
  protected cellDraft: DraftValue = null;
  protected readonly editError = signal<string | null>(null);
  /** Rows with a save in progress; they cannot be edited until it ends. */
  protected readonly savingRows = signal<ReadonlySet<number>>(new Set());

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

  protected isEditing(course: CourseListItem, field: EditableField): boolean {
    const editing = this.editing();
    return editing?.pkid === course.pkid && editing.field === field;
  }

  /** Opens a cell's editor (on double-click). Ignored while another cell is open with an error. */
  protected edit(course: CourseListItem, field: EditableField): void {
    if (this.editing() || this.savingRows().has(course.pkid)) return;
    window.getSelection()?.removeAllRanges(); // a double-click selects the word under the mouse
    this.cellDraft = this.draftOf(course, field);
    this.editError.set(null);
    this.editing.set({ pkid: course.pkid, field });
    afterNextRender(
      () =>
        this.host.nativeElement
          .querySelector<HTMLElement>('td.editing input, td.editing [role=combobox]')
          ?.focus(),
      { injector: this.injector },
    );
  }

  /**
   * Saves once focus has left the editor. While its calendar or option list is open, focus is
   * there and the cell stays open; closing it calls this again.
   */
  protected leave(cell: HTMLElement, overlayOpen?: boolean | null): void {
    if (overlayOpen) return;
    const editing = this.editing();
    setTimeout(() => {
      if (this.editing() === editing && !cell.contains(document.activeElement)) this.commit();
    });
  }

  /** Validates the editor's value and, if it is valid, closes the editor and saves any change. */
  protected commit(): void {
    const editing = this.editing();
    const course = editing && this.courses().find((item) => item.pkid === editing.pkid);
    if (!editing || !course) return this.cancel();

    const error = validate(editing.field, this.cellDraft, course);
    this.editError.set(error);
    if (error) return;

    this.editing.set(null);
    const changes = this.changesOf(editing.field, this.cellDraft);
    const changed = (Object.keys(changes) as (keyof CourseListItem)[]).some(
      (key) => JSON.stringify(changes[key]) !== JSON.stringify(course[key]),
    );
    if (changed) this.save(course, changes);
  }

  /** Closes the editor without saving (Escape). */
  protected cancel(): void {
    this.editing.set(null);
    this.editError.set(null);
  }

  /**
   * Shows the change at once and saves it through the update endpoint, which takes the whole
   * course: the list leaves the long text out, so the course is read first. On failure the row
   * goes back to what it was.
   */
  private save(previous: CourseListItem, changes: Partial<CourseListItem>): void {
    const pkid = previous.pkid;
    const replaceRow = (row: CourseListItem) =>
      this.courses.update((list) => list.map((item) => (item.pkid === pkid ? row : item)));
    const setSaving = (saving: boolean) =>
      this.savingRows.update((rows) => {
        const next = new Set(rows);
        if (saving) next.add(pkid);
        else next.delete(pkid);
        return next;
      });

    const updated = { ...previous, ...changes };
    replaceRow(updated);
    setSaving(true);
    this.service
      .get(String(pkid))
      .pipe(switchMap((course) => this.service.update(toRequest({ ...course, ...changes }))))
      .subscribe({
        next: () => {
          setSaving(false);
          this.messages.add({ severity: 'success', summary: '已儲存', detail: updated.title });
        },
        error: (error) => {
          setSaving(false);
          replaceRow(previous);
          this.showError('儲存失敗', error);
        },
      });
  }

  private draftOf(course: CourseListItem, field: EditableField): DraftValue {
    switch (field) {
      case 'publishStatus':
        return course.publishStatus.pkid;
      case 'scheduleOn':
      case 'scheduleOff':
        return parseIsoDate(course[field]);
      default:
        return course[field];
    }
  }

  /** The row's new values; called only with a valid draft. */
  private changesOf(field: EditableField, value: DraftValue): Partial<CourseListItem> {
    switch (field) {
      case 'title':
      case 'prodCourseId':
        return { [field]: String(value).trim() };
      case 'publishStatus':
        return {
          publishStatus: this.publishStatuses().find((status) => status.pkid === value) ?? {
            pkid: value as number,
            description: '',
          },
        };
      case 'scheduleOn':
      case 'scheduleOff':
        return { [field]: toIsoDate(value as Date) };
      default:
        return { [field]: value };
    }
  }

  private showError(summary: string, error: unknown): void {
    this.messages.add({ severity: 'error', summary, detail: apiErrorMessage(error), life: 6000 });
  }
}
