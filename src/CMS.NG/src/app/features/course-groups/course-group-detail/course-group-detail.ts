import { Component, OnInit, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ButtonModule } from 'primeng/button';

import { RowAuditBadge } from '../../../core/components/row-audit-badge/row-audit-badge';
import { CourseGroup } from '../../../core/models/course-group';
import { CourseGroupService } from '../../../core/services/course-group.service';
import { apiErrorMessage } from '../../../core/utils/api-error.util';

@Component({
  selector: 'app-course-group-detail',
  imports: [RowAuditBadge, RouterLink, ButtonModule],
  templateUrl: './course-group-detail.html',
  styleUrl: './course-group-detail.scss',
})
export class CourseGroupDetail implements OnInit {
  private readonly service = inject(CourseGroupService);

  /** Route parameter: the pkid. */
  readonly id = input.required<string>();

  protected readonly group = signal<CourseGroup | null>(null);
  protected readonly error = signal<string | null>(null);

  ngOnInit(): void {
    this.service.get(this.id()).subscribe({
      next: (group) => this.group.set(group),
      error: (error) => this.error.set(apiErrorMessage(error)),
    });
  }
}
