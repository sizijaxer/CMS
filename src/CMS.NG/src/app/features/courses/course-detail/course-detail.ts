import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ButtonModule } from 'primeng/button';

import { RowAuditBadge } from '../../../core/components/row-audit-badge/row-audit-badge';
import { Course } from '../../../core/models/course';
import { CourseService } from '../../../core/services/course.service';
import { apiErrorMessage } from '../../../core/utils/api-error.util';
import { toIsoDate } from '../../../core/utils/date.util';
import { courseExportBlock } from '../course-print-sheet/course-export-block';
import { CoursePrintSheet } from '../course-print-sheet/course-print-sheet';
import { CourseQrCode } from '../course-qr-code/course-qr-code';

@Component({
  selector: 'app-course-detail',
  imports: [
    RowAuditBadge,
    DatePipe,
    DecimalPipe,
    RouterLink,
    ButtonModule,
    CoursePrintSheet,
    CourseQrCode,
  ],
  templateUrl: './course-detail.html',
  styleUrl: './course-detail.scss',
})
export class CourseDetail implements OnInit {
  private readonly service = inject(CourseService);

  /** Route parameter: the pkid. */
  readonly id = input.required<string>();

  protected readonly course = signal<Course | null>(null);
  protected readonly error = signal<string | null>(null);
  /** The day the course was loaded, `yyyy-MM-dd`: the button, the line under it and the sheet all use this one. */
  protected readonly today = signal('');
  /** Why the course cannot be exported as a PDF; null when it can. */
  protected readonly exportBlock = computed(() => {
    const course = this.course();
    return course && courseExportBlock(course, this.today());
  });

  ngOnInit(): void {
    this.service.get(this.id()).subscribe({
      next: (course) => {
        this.today.set(toIsoDate(new Date()));
        this.course.set(course);
      },
      error: (error) => this.error.set(apiErrorMessage(error)),
    });
  }

  /** Prints the customer sheet; the user picks 「另存為 PDF」 in the browser's dialog. */
  protected exportPdf(): void {
    window.print();
  }

  /** The long text columns, shown as plain text: they can hold HTML, which must never run here. */
  protected texts(course: Course): { label: string; value: string | null }[] {
    return [
      { label: '教材', value: course.material },
      { label: '課程目標', value: course.objective },
      { label: '適合對象', value: course.target },
      { label: '先備知識', value: course.prerequisites },
      { label: '課程大綱', value: course.outline },
      { label: '考試／認證說明', value: course.towardCertOrExam },
      { label: '備註', value: course.note },
      { label: '其他資訊', value: course.otherInfo },
    ];
  }
}
