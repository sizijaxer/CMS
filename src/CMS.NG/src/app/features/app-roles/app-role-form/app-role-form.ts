import { Component, OnInit, inject, input, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { InputNumberModule } from 'primeng/inputnumber';
import { InputTextModule } from 'primeng/inputtext';
import { MultiSelectModule } from 'primeng/multiselect';
import { Observable, forkJoin, of } from 'rxjs';

import { AppRole, AppRoleRequest } from '../../../core/models/app-role';
import { RowAuditBadge } from '../../../core/components/row-audit-badge/row-audit-badge';
import { AppRoleService } from '../../../core/services/app-role.service';
import { LookupService } from '../../../core/services/lookup.service';
import { apiErrorMessage } from '../../../core/utils/api-error.util';

const NOT_BLANK = /\S/;
/** '/', "." and ".." do not survive as a URL path segment; the API rejects them too. */
const ROLE_ID = /^(?!\s*\.{1,2}\s*$)[^/]+$/;

@Component({
  selector: 'app-app-role-form',
  imports: [
    RowAuditBadge,
    ReactiveFormsModule,
    RouterLink,
    ButtonModule,
    InputNumberModule,
    InputTextModule,
    MultiSelectModule,
  ],
  templateUrl: './app-role-form.html',
  styleUrl: './app-role-form.scss',
})
export class AppRoleForm implements OnInit {
  private readonly roleService = inject(AppRoleService);
  private readonly lookupService = inject(LookupService);
  private readonly router = inject(Router);
  private readonly messages = inject(MessageService);

  /** Route parameter: the RoleId when editing, absent when adding. */
  readonly id = input<string>();

  protected readonly userOptions = signal<{ userId: string; label: string }[]>([]);
  /** The loaded record's pkid, for its RowAudit history; null when adding. */
  protected readonly pkid = signal<number | null>(null);
  protected readonly ready = signal(false);
  protected readonly loadError = signal<string | null>(null);
  protected readonly saving = signal(false);

  protected readonly form = new FormGroup({
    roleId: new FormControl('', {
      nonNullable: true,
      validators: [
        Validators.required,
        Validators.pattern(NOT_BLANK),
        Validators.pattern(ROLE_ID),
        Validators.maxLength(200),
      ],
    }),
    roleName: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.pattern(NOT_BLANK), Validators.maxLength(200)],
    }),
    permissionLevel: new FormControl<number | null>(100, Validators.required),
    description: new FormControl<string | null>(null, Validators.maxLength(400)),
    userIds: new FormControl<string[]>([], { nonNullable: true }),
  });

  ngOnInit(): void {
    const id = this.id();
    const role$: Observable<AppRole | null> =
      id === undefined ? of(null) : this.roleService.get(id);

    forkJoin({ users: this.lookupService.getAppUsers(), role: role$ }).subscribe({
      next: ({ users, role }) => {
        this.userOptions.set(
          users.map((user) => ({
            userId: user.userId,
            label: `${user.userName} (${user.userId})${user.isActive ? '' : '（停用）'}`,
          })),
        );
        if (role) {
          this.pkid.set(role.pkid);
          this.form.patchValue({ ...role, userIds: role.users.map((user) => user.userId) });
          this.form.controls.roleId.disable();
        }
        this.ready.set(true);
      },
      error: (error) => this.loadError.set(apiErrorMessage(error)),
    });
  }

  protected showError(name: 'roleId' | 'roleName' | 'permissionLevel' | 'description'): boolean {
    const control = this.form.controls[name];
    return control.invalid && control.touched;
  }

  protected save(): void {
    if (!this.ready() || this.saving()) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const value = this.form.getRawValue();
    const request: AppRoleRequest = {
      roleId: value.roleId.trim(),
      roleName: value.roleName.trim(),
      permissionLevel: value.permissionLevel!,
      description: value.description?.trim() || null,
      userIds: value.userIds,
    };
    const save$: Observable<unknown> =
      this.id() === undefined ? this.roleService.create(request) : this.roleService.update(request);

    this.saving.set(true);
    save$.subscribe({
      next: () => {
        this.messages.add({ severity: 'success', summary: '已儲存', detail: request.roleId });
        this.router.navigate(['/app-roles', request.roleId]);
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
