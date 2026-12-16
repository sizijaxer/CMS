import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import {
  AbstractControl,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { CheckboxModule } from 'primeng/checkbox';
import { DatePickerModule } from 'primeng/datepicker';
import { InputNumberModule } from 'primeng/inputnumber';
import { InputTextModule } from 'primeng/inputtext';
import { MultiSelectModule } from 'primeng/multiselect';
import { SelectModule } from 'primeng/select';
import { TextareaModule } from 'primeng/textarea';
import { Observable, forkJoin, map, of } from 'rxjs';

import { RowAuditBadge } from '../../../core/components/row-audit-badge/row-audit-badge';
import { DateInput } from '../../../core/directives/date-input.directive';
import {
  CertificationLookup,
  Course,
  CourseRequest,
  JobCategoryLookup,
} from '../../../core/models/course';
import { CourseGroupLookup } from '../../../core/models/course-group';
import { PartnerLookup } from '../../../core/models/partner';
import { PublishStatusLookup } from '../../../core/models/publish-status';
import { CourseService } from '../../../core/services/course.service';
import { LookupService } from '../../../core/services/lookup.service';
import { apiErrorMessage } from '../../../core/utils/api-error.util';
import { addYears, parseIsoDate, toIsoDate } from '../../../core/utils/date.util';
import { maxVarcharBytes } from '../../../core/utils/varchar.util';

const NOT_BLANK = /\S/;
const requiredText = (maxLength: number) => [
  Validators.required,
  Validators.pattern(NOT_BLANK),
  Validators.maxLength(maxLength),
];
const requiredCode = [Validators.required, Validators.pattern(NOT_BLANK), maxVarcharBytes(50)];

/** The off date may not be earlier than the on date. */
function scheduleOrder(group: AbstractControl): ValidationErrors | null {
  const on = group.get('scheduleOn')?.value as Date | null;
  const off = group.get('scheduleOff')?.value as Date | null;
  return on && off && off < on ? { scheduleOrder: true } : null;
}

/** The text areas: field, label and rows; the limit is on the control. */
const TEXT_AREAS = [
  { field: 'material', label: '教材', rows: 3, max: 500 },
  { field: 'target', label: '適合對象', rows: 3, max: 500 },
  { field: 'objective', label: '課程目標', rows: 6, max: 4000 },
  { field: 'prerequisites', label: '先備知識', rows: 6, max: 4000 },
  { field: 'outline', label: '課程大綱', rows: 10, max: null },
  { field: 'towardCertOrExam', label: '考試／認證說明', rows: 6, max: null },
  { field: 'note', label: '備註', rows: 6, max: 4000 },
  { field: 'otherInfo', label: '其他資訊', rows: 6, max: 4000 },
] as const;

type TextField = (typeof TEXT_AREAS)[number]['field'];
type FieldName =
  | 'title'
  | 'officialTitle'
  | 'courseId'
  | 'prodCourseId'
  | 'friendlyUrl'
  | 'displayOrder'
  | 'partnerPkid'
  | 'publishStatusPkid'
  | 'scheduleOn'
  | 'scheduleOff'
  | 'hour'
  | 'listPrice'
  | 'learningCredit'
  | TextField;

@Component({
  selector: 'app-course-form',
  imports: [
    RowAuditBadge,
    ReactiveFormsModule,
    RouterLink,
    ButtonModule,
    CheckboxModule,
    DateInput,
    DatePickerModule,
    InputNumberModule,
    InputTextModule,
    MultiSelectModule,
    SelectModule,
    TextareaModule,
  ],
  templateUrl: './course-form.html',
  styleUrl: './course-form.scss',
})
export class CourseForm implements OnInit {
  private readonly service = inject(CourseService);
  private readonly lookups = inject(LookupService);
  private readonly router = inject(Router);
  private readonly messages = inject(MessageService);

  /** Route parameter: the pkid when editing, absent when adding. */
  readonly id = input<string>();

  protected readonly ready = signal(false);
  protected readonly loadError = signal<string | null>(null);
  protected readonly saving = signal(false);
  /** The loaded course's pkid; the database assigns it when adding. */
  protected readonly pkid = signal<number | null>(null);

  protected readonly partners = signal<PartnerLookup[]>([]);
  protected readonly courseGroups = signal<CourseGroupLookup[]>([]);
  protected readonly publishStatuses = signal<PublishStatusLookup[]>([]);
  protected readonly certifications = signal<(CertificationLookup & { label: string })[]>([]);
  protected readonly jobCategories = signal<JobCategoryLookup[]>([]);
  protected readonly bigLists = computed(() => this.courseGroups().length >= 100);

  protected readonly textAreas = TEXT_AREAS;

  protected readonly form = new FormGroup(
    {
      title: new FormControl('', { nonNullable: true, validators: requiredText(200) }),
      officialTitle: new FormControl<string | null>(null, Validators.maxLength(300)),
      // varchar(50): the limit counts bytes. The code is fixed once the course exists.
      courseId: new FormControl('', { nonNullable: true, validators: requiredCode }),
      prodCourseId: new FormControl('', { nonNullable: true, validators: requiredCode }),
      friendlyUrl: new FormControl('', { nonNullable: true, validators: requiredText(100) }),
      displayOrder: new FormControl<number | null>(0, Validators.required),
      partnerPkid: new FormControl<number | null>(null, Validators.required),
      courseGroupPkid: new FormControl<number | null>(null),
      publishStatusPkid: new FormControl<number | null>(null, Validators.required),
      scheduleOn: new FormControl<Date | null>(null, Validators.required),
      scheduleOff: new FormControl<Date | null>(null, Validators.required),
      hour: new FormControl<number | null>(0, [
        Validators.required,
        Validators.min(0),
        Validators.max(32767),
      ]),
      listPrice: new FormControl<number | null>(0, [
        Validators.required,
        Validators.min(0),
        Validators.max(999999999),
      ]),
      learningCredit: new FormControl<number | null>(0, [
        Validators.required,
        Validators.min(0),
        Validators.max(99999999.9),
      ]),
      canRepeat: new FormControl(false, { nonNullable: true }),
      material: new FormControl<string | null>(null, Validators.maxLength(500)),
      target: new FormControl<string | null>(null, Validators.maxLength(500)),
      objective: new FormControl<string | null>(null, Validators.maxLength(4000)),
      prerequisites: new FormControl<string | null>(null, Validators.maxLength(4000)),
      outline: new FormControl<string | null>(null),
      towardCertOrExam: new FormControl<string | null>(null),
      note: new FormControl<string | null>(null, Validators.maxLength(4000)),
      otherInfo: new FormControl<string | null>(null, Validators.maxLength(4000)),
      certificationPkids: new FormControl<number[]>([], { nonNullable: true }),
      jobCategoryPkids: new FormControl<number[]>([], { nonNullable: true }),
    },
    { validators: scheduleOrder },
  );

  ngOnInit(): void {
    // Until the off date is touched, it follows the on date, ten years later (adding only).
    this.form.controls.scheduleOn.valueChanges.subscribe((on) => {
      const off = this.form.controls.scheduleOff;
      if (this.id() === undefined && on && !off.dirty) off.setValue(addYears(on, 10));
    });

    const id = this.id();
    const course$: Observable<Course | null> = id === undefined ? of(null) : this.service.get(id);
    forkJoin({
      partners: this.lookups.getPartners(),
      courseGroups: this.lookups.getCourseGroups(),
      publishStatuses: this.lookups.getPublishStatuses(),
      certifications: this.lookups.getCertifications(),
      jobCategories: this.lookups.getJobCategories(),
      course: course$,
    }).subscribe({
      next: (loaded) => {
        this.partners.set(loaded.partners);
        this.courseGroups.set(loaded.courseGroups);
        this.publishStatuses.set(loaded.publishStatuses);
        this.certifications.set(
          loaded.certifications.map((item) => ({
            ...item,
            label: `${item.partnerName} ${item.title}`,
          })),
        );
        this.jobCategories.set(loaded.jobCategories);
        if (loaded.course) this.fill(loaded.course);
        this.ready.set(true);
      },
      error: (error) => this.loadError.set(apiErrorMessage(error)),
    });
  }

  private fill(course: Course): void {
    this.pkid.set(course.pkid);
    this.form.patchValue(
      {
        ...course,
        partnerPkid: course.partner.pkid,
        courseGroupPkid: course.courseGroup?.pkid ?? null,
        publishStatusPkid: course.publishStatus.pkid,
        scheduleOn: parseIsoDate(course.scheduleOn),
        scheduleOff: parseIsoDate(course.scheduleOff),
        certificationPkids: course.certifications.map((item) => item.pkid),
        jobCategoryPkids: course.jobCategories.map((item) => item.pkid),
      },
      { emitEvent: false },
    );
    this.form.controls.courseId.disable();
  }

  protected showError(name: FieldName): boolean {
    const control = this.form.controls[name];
    return control.invalid && control.touched;
  }

  protected showScheduleOrderError(): boolean {
    const { scheduleOn, scheduleOff } = this.form.controls;
    return this.form.hasError('scheduleOrder') && (scheduleOn.touched || scheduleOff.touched);
  }

  protected save(): void {
    if (!this.ready() || this.saving()) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const value = this.form.getRawValue();
    const text = (v: string | null) => v?.trim() || null;
    const request: CourseRequest = {
      pkid: this.pkid() ?? 0,
      title: value.title.trim(),
      officialTitle: text(value.officialTitle),
      courseId: value.courseId.trim(),
      prodCourseId: value.prodCourseId.trim(),
      friendlyUrl: value.friendlyUrl.trim(),
      displayOrder: value.displayOrder!,
      partnerPkid: value.partnerPkid!,
      courseGroupPkid: value.courseGroupPkid,
      publishStatusPkid: value.publishStatusPkid!,
      scheduleOn: toIsoDate(value.scheduleOn!),
      scheduleOff: toIsoDate(value.scheduleOff!),
      hour: value.hour!,
      listPrice: value.listPrice!,
      learningCredit: value.learningCredit!,
      canRepeat: value.canRepeat,
      material: text(value.material),
      objective: text(value.objective),
      target: text(value.target),
      prerequisites: text(value.prerequisites),
      outline: text(value.outline),
      towardCertOrExam: text(value.towardCertOrExam),
      note: text(value.note),
      otherInfo: text(value.otherInfo),
      certificationPkids: value.certificationPkids,
      jobCategoryPkids: value.jobCategoryPkids,
    };
    const save$: Observable<number> =
      this.id() === undefined
        ? this.service.create(request).pipe(map((course) => course.pkid))
        : this.service.update(request).pipe(map(() => request.pkid));

    this.saving.set(true);
    save$.subscribe({
      next: (pkid) => {
        this.messages.add({ severity: 'success', summary: '已儲存', detail: request.title });
        this.router.navigate(['/courses', pkid]);
      },
      error: (error) => {
        this.saving.set(false);
        this.messages.add({
          severity: 'error',
          summary: '儲存失敗',
          detail: apiErrorMessage(error),
          life: 6000,
        });
      },
    });
  }
}
