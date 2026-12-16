import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, inject, input, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { CheckboxModule } from 'primeng/checkbox';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { InputTextModule } from 'primeng/inputtext';
import { MultiSelectModule } from 'primeng/multiselect';
import { Observable, forkJoin, of } from 'rxjs';

import { AppRoleLookup, AppUser, AppUserRequest } from '../../../core/models/app-user';
import { RowAuditBadge } from '../../../core/components/row-audit-badge/row-audit-badge';
import { AppUserService } from '../../../core/services/app-user.service';
import { AuthService } from '../../../core/services/auth.service';
import { LookupService } from '../../../core/services/lookup.service';
import { apiErrorMessage } from '../../../core/utils/api-error.util';

const NOT_BLANK = /\S/;
/** '/', "." and ".." do not survive as a URL path segment; the API rejects them too. */
const USER_ID = /^(?!\s*\.{1,2}\s*$)[^/]+$/;

@Component({
  selector: 'app-app-user-form',
  imports: [
    RowAuditBadge,
    ReactiveFormsModule,
    RouterLink,
    ButtonModule,
    CheckboxModule,
    ConfirmDialogModule,
    InputTextModule,
    MultiSelectModule,
  ],
  templateUrl: './app-user-form.html',
  styleUrl: './app-user-form.scss',
  providers: [ConfirmationService],
})
export class AppUserForm implements OnInit {
  private readonly userService = inject(AppUserService);
  private readonly lookupService = inject(LookupService);
  private readonly router = inject(Router);
  private readonly messages = inject(MessageService);
  private readonly confirmation = inject(ConfirmationService);
  /** The reset button shows only for Admin; the API enforces the role too. */
  protected readonly auth = inject(AuthService);

  /** Route parameter: the UserId when editing, absent when adding. */
  readonly id = input<string>();

  protected readonly roleOptions = signal<AppRoleLookup[]>([]);
  /** The loaded record's pkid, for its RowAudit history; null when adding. */
  protected readonly pkid = signal<number | null>(null);
  protected readonly ready = signal(false);
  protected readonly loadError = signal<string | null>(null);
  protected readonly saving = signal(false);
  protected readonly resetting = signal(false);

  // No password control: the API sets it (default password on create) and never accepts one.
  protected readonly form = new FormGroup({
    userId: new FormControl('', {
      nonNullable: true,
      validators: [
        Validators.required,
        Validators.pattern(NOT_BLANK),
        Validators.pattern(USER_ID),
        Validators.maxLength(200),
      ],
    }),
    userName: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.pattern(NOT_BLANK), Validators.maxLength(200)],
    }),
    isActive: new FormControl(true, { nonNullable: true }),
    roleIds: new FormControl<string[]>([], { nonNullable: true }),
  });

  ngOnInit(): void {
    const id = this.id();
    const user$: Observable<AppUser | null> =
      id === undefined ? of(null) : this.userService.get(id);

    forkJoin({ roles: this.lookupService.getAppRoles(), user: user$ }).subscribe({
      next: ({ roles, user }) => {
        this.roleOptions.set(roles);
        if (user) {
          this.pkid.set(user.pkid);
          this.form.patchValue({
            userId: user.userId,
            userName: user.userName,
            isActive: user.isActive,
            roleIds: user.roles.map((role) => role.roleId),
          });
          this.form.controls.userId.disable();
        }
        this.ready.set(true);
      },
      error: (error) => this.loadError.set(apiErrorMessage(error)),
    });
  }

  protected showError(name: 'userId' | 'userName'): boolean {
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
    const request: AppUserRequest = {
      userId: value.userId.trim(),
      userName: value.userName.trim(),
      isActive: value.isActive,
      roleIds: value.roleIds,
    };
    const save$: Observable<unknown> =
      this.id() === undefined ? this.userService.create(request) : this.userService.update(request);

    this.saving.set(true);
    save$.subscribe({
      next: () => {
        this.messages.add({ severity: 'success', summary: '已儲存', detail: request.userId });
        this.router.navigate(['/app-users', request.userId]);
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

  protected confirmResetPassword(): void {
    const userId = this.id();
    if (userId === undefined || this.resetting()) return;
    this.confirmation.confirm({
      header: '重設密碼確認',
      acceptLabel: '重設',
      rejectLabel: '取消',
      acceptButtonProps: { severity: 'danger' },
      rejectButtonProps: { severity: 'secondary' },
      defaultFocus: 'reject',
      accept: () => this.resetPassword(userId),
    });
  }

  private resetPassword(userId: string): void {
    this.resetting.set(true);
    this.userService.resetPassword(userId).subscribe({
      next: () => {
        this.resetting.set(false);
        this.messages.add({ severity: 'success', summary: '已重設為預設密碼', detail: userId });
      },
      error: (error: unknown) => {
        this.resetting.set(false);
        this.messages.add({
          severity: 'error',
          summary: '重設密碼失敗',
          detail:
            error instanceof HttpErrorResponse && error.status === 403
              ? '只有系統管理員 (Admin) 可以重設密碼'
              : apiErrorMessage(error),
          life: 6000,
        });
      },
    });
  }
}
