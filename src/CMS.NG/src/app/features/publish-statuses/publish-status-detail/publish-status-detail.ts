import { Component, OnInit, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ButtonModule } from 'primeng/button';

import { RowAuditBadge } from '../../../core/components/row-audit-badge/row-audit-badge';
import { PublishStatus } from '../../../core/models/publish-status';
import { PublishStatusService } from '../../../core/services/publish-status.service';
import { apiErrorMessage } from '../../../core/utils/api-error.util';

@Component({
  selector: 'app-publish-status-detail',
  imports: [RowAuditBadge, RouterLink, ButtonModule],
  templateUrl: './publish-status-detail.html',
  styleUrl: './publish-status-detail.scss',
})
export class PublishStatusDetail implements OnInit {
  private readonly service = inject(PublishStatusService);

  /** Route parameter: the pkid. */
  readonly id = input.required<string>();

  protected readonly status = signal<PublishStatus | null>(null);
  protected readonly error = signal<string | null>(null);

  ngOnInit(): void {
    this.service.get(this.id()).subscribe({
      next: (status) => this.status.set(status),
      error: (error) => this.error.set(apiErrorMessage(error)),
    });
  }
}
