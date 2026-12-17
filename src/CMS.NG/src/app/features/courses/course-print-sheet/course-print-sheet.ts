import { Component, DestroyRef, computed, inject, input } from '@angular/core';
import { Title } from '@angular/platform-browser';

import { Course } from '../../../core/models/course';
import { htmlToText } from '../../../core/utils/html-to-text.util';
import { CourseQrCode } from '../course-qr-code/course-qr-code';
import { slashDate } from './course-export-block';

interface Field {
  label: string;
  value: string;
}

/**
 * The customer's A4 course sheet: hidden on screen, and the only thing printed while it is on the page (see the print
 * block in styles.scss). Labels are those of the public course page. Design: docs/designs/course-pdf.md.
 */
@Component({
  selector: 'app-course-print-sheet',
  imports: [CourseQrCode],
  templateUrl: './course-print-sheet.html',
  styleUrl: './course-print-sheet.scss',
  host: { '(window:beforeprint)': 'setTitle()', '(window:afterprint)': 'restoreTitle()' },
})
export class CoursePrintSheet {
  private readonly title = inject(Title);

  readonly course = input.required<Course>();
  /** The day the course was loaded, `yyyy-MM-dd`. */
  readonly asOf = input.required<string>();

  protected readonly asOfText = computed(() => `資料日期 As of ${slashDate(this.asOf())}`);

  protected readonly subtitle = computed(() => {
    const { officialTitle, title } = this.course();
    const subtitle = officialTitle?.trim() ?? '';
    return subtitle === title.trim() ? '' : subtitle;
  });

  protected readonly facts = computed(() => {
    const { courseId, partner, hour, listPrice } = this.course();
    return withValue([
      { label: '簡介代碼 Course ID', value: courseId },
      { label: '原廠 Vendor', value: partner.name },
      { label: '時數 Duration', value: hour ? `${hour} 小時 hours` : '' },
      {
        label: '費用 List Price',
        value: listPrice
          ? `NT$ ${listPrice.toLocaleString('en-US', { maximumFractionDigits: 0 })}`
          : '',
      },
    ]);
  });

  protected readonly sections = computed(() => {
    const course = this.course();
    return withValue([
      { label: '教材 Materials', value: htmlToText(course.material) },
      { label: '課程目標 Objectives', value: htmlToText(course.objective) },
      { label: '適合對象 Target Audience', value: htmlToText(course.target) },
      { label: '預備知識 Prerequisites', value: htmlToText(course.prerequisites) },
      { label: '課程內容 Course Outline', value: htmlToText(course.outline) },
      { label: '學會技能 Skills You Will Gain', value: htmlToText(course.towardCertOrExam) },
      {
        label: '認證 Certifications',
        value: course.certifications.map((c) => `${c.partnerName} ${c.title}`).join('、'),
      },
      {
        label: '職務類別 Job Categories',
        value: course.jobCategories.map((c) => c.description).join('、'),
      },
    ]);
  });

  /** The page title while printing is changed; null otherwise. */
  private savedTitle: string | null = null;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.restoreTitle());
  }

  /** The browser suggests the page title as the file name. */
  protected setTitle(): void {
    this.savedTitle ??= this.title.getTitle();
    this.title.setTitle(this.course().courseId);
  }

  protected restoreTitle(): void {
    if (this.savedTitle === null) return;
    this.title.setTitle(this.savedTitle);
    this.savedTitle = null;
  }
}

const withValue = (fields: Field[]): Field[] => fields.filter((field) => field.value.trim() !== '');
