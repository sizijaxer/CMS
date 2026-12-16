import { Component, OnInit, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { TagModule } from 'primeng/tag';

import { RowAuditBadge } from '../../../core/components/row-audit-badge/row-audit-badge';
import { AppRole } from '../../../core/models/app-role';
import { AppRoleService } from '../../../core/services/app-role.service';
import { apiErrorMessage } from '../../../core/utils/api-error.util';

@Component({
  selector: 'app-app-role-detail',
  imports: [RowAuditBadge, RouterLink, ButtonModule, TagModule],
  templateUrl: './app-role-detail.html',
  styleUrl: './app-role-detail.scss',
})
export class AppRoleDetail implements OnInit {
  private readonly service = inject(AppRoleService);

  /** Route parameter: the RoleId. */
  readonly id = input.required<string>();

  protected readonly role = signal<AppRole | null>(null);
  protected readonly error = signal<string | null>(null);

  ngOnInit(): void {
    this.service.get(this.id()).subscribe({
      next: (role) => this.role.set(role),
      error: (error) => this.error.set(apiErrorMessage(error)),
    });
  }
}
