import { DatePipe } from '@angular/common';
import { Component, OnInit, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { TagModule } from 'primeng/tag';

import { RowAuditBadge } from '../../../core/components/row-audit-badge/row-audit-badge';
import { AppUser } from '../../../core/models/app-user';
import { AppUserService } from '../../../core/services/app-user.service';
import { apiErrorMessage } from '../../../core/utils/api-error.util';

@Component({
  selector: 'app-app-user-detail',
  imports: [RowAuditBadge, DatePipe, RouterLink, ButtonModule, TagModule],
  templateUrl: './app-user-detail.html',
  styleUrl: './app-user-detail.scss',
})
export class AppUserDetail implements OnInit {
  private readonly service = inject(AppUserService);

  /** Route parameter: the UserId. */
  readonly id = input.required<string>();

  protected readonly user = signal<AppUser | null>(null);
  protected readonly error = signal<string | null>(null);

  ngOnInit(): void {
    this.service.get(this.id()).subscribe({
      next: (user) => this.user.set(user),
      error: (error) => this.error.set(apiErrorMessage(error)),
    });
  }
}
