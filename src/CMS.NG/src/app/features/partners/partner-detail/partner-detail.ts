import { Component, OnInit, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ButtonModule } from 'primeng/button';

import { RowAuditBadge } from '../../../core/components/row-audit-badge/row-audit-badge';
import { Partner } from '../../../core/models/partner';
import { PartnerService } from '../../../core/services/partner.service';
import { apiErrorMessage } from '../../../core/utils/api-error.util';

@Component({
  selector: 'app-partner-detail',
  imports: [RowAuditBadge, RouterLink, ButtonModule],
  templateUrl: './partner-detail.html',
  styleUrl: './partner-detail.scss',
})
export class PartnerDetail implements OnInit {
  private readonly service = inject(PartnerService);

  /** Route parameter: the pkid. */
  readonly id = input.required<string>();

  protected readonly partner = signal<Partner | null>(null);
  protected readonly error = signal<string | null>(null);

  ngOnInit(): void {
    this.service.get(this.id()).subscribe({
      next: (partner) => this.partner.set(partner),
      error: (error) => this.error.set(apiErrorMessage(error)),
    });
  }
}
