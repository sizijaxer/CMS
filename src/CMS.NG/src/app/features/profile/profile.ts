import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { TagModule } from 'primeng/tag';

import { AuthService } from '../../core/services/auth.service';
import { apiErrorMessage } from '../../core/utils/api-error.util';
import {
  PASSWORD_POLICY_MESSAGE,
  passwordPolicyValidator,
  passwordsMatchValidator,
} from '../../core/utils/password.util';

type PasswordField = 'currentPassword' | 'newPassword' | 'confirmPassword';

const NOT_BLANK = /\S/;

/**
 * 我的資料: the signed-in user may change only their own name and password. UserId and roles are shown, not edited.
 */
@Component({
  selector: 'app-profile',
  imports: [ReactiveFormsModule, ButtonModule, InputTextModule, TagModule],
  templateUrl: './profile.html',
  styleUrl: './profile.scss',
})
export class Profile {
  private readonly messages = inject(MessageService);
  protected readonly auth = inject(AuthService);

  protected readonly saving = signal(false);

  protected readonly form = new FormGroup({
    userName: new FormControl(this.auth.userName(), {
      nonNullable: true,
      validators: [Validators.required, Validators.pattern(NOT_BLANK), Validators.maxLength(200)],
    }),
  });

  protected showError(): boolean {
    const control = this.form.controls.userName;
    return control.invalid && (control.touched || control.dirty);
  }

  protected save(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.saving.set(true);
    this.auth.updateProfile(this.form.controls.userName.value.trim()).subscribe({
      next: (saved) => {
        this.saving.set(false);
        this.form.reset({ userName: saved.userName });
        this.messages.add({ severity: 'success', summary: '已儲存', detail: saved.userName });
      },
      error: (error) => {
        this.saving.set(false);
        this.messages.add({
          severity: 'error',
          summary: '儲存失敗',
          detail: apiErrorMessage(error),
        });
      },
    });
  }

  // ---- 變更密碼 ----

  protected readonly policyMessage = PASSWORD_POLICY_MESSAGE;
  protected readonly passwordFields = [
    { name: 'currentPassword', label: '目前密碼', autocomplete: 'current-password' },
    { name: 'newPassword', label: '新密碼', autocomplete: 'new-password' },
    { name: 'confirmPassword', label: '確認新密碼', autocomplete: 'new-password' },
  ] as const;
  protected readonly changingPassword = signal(false);

  protected readonly passwordForm = new FormGroup(
    {
      currentPassword: new FormControl('', { nonNullable: true, validators: Validators.required }),
      newPassword: new FormControl('', {
        nonNullable: true,
        validators: [Validators.required, passwordPolicyValidator],
      }),
      confirmPassword: new FormControl('', { nonNullable: true, validators: Validators.required }),
    },
    { validators: passwordsMatchValidator('newPassword', 'confirmPassword') },
  );

  /** A server message for the field (wrong current password, ...), cleared when the field changes. */
  protected readonly serverErrors = signal<Partial<Record<PasswordField, string>>>({});

  constructor() {
    for (const name of ['currentPassword', 'newPassword', 'confirmPassword'] as const) {
      this.passwordForm.controls[name].valueChanges.subscribe(() =>
        this.serverErrors.update(({ [name]: _, ...rest }) => rest),
      );
    }
  }

  protected passwordError(name: PasswordField): string | null {
    const control = this.passwordForm.controls[name];
    const server = this.serverErrors()[name];
    if (server) return server;
    if (!control.touched && !control.dirty) return null;
    if (control.hasError('required')) return '必填';
    if (control.hasError('passwordPolicy')) return PASSWORD_POLICY_MESSAGE;
    if (name === 'confirmPassword' && this.passwordForm.hasError('passwordMismatch')) {
      return '新密碼與確認新密碼不一致';
    }
    return null;
  }

  protected changePassword(): void {
    if (this.passwordForm.invalid) {
      this.passwordForm.markAllAsTouched();
      return;
    }
    this.changingPassword.set(true);
    this.auth.changePassword(this.passwordForm.getRawValue()).subscribe({
      next: () => {
        this.changingPassword.set(false);
        this.passwordForm.reset();
        this.messages.add({ severity: 'success', summary: '密碼已變更' });
      },
      error: (error: unknown) => {
        this.changingPassword.set(false);
        const fields = this.fieldErrors(error);
        if (fields) {
          this.serverErrors.set(fields);
        } else {
          this.messages.add({
            severity: 'error',
            summary: '變更失敗',
            detail: apiErrorMessage(error),
          });
        }
      },
    });
  }

  /** The 400's errors by form field (the API keys them by property name, e.g. CurrentPassword). */
  private fieldErrors(error: unknown): Partial<Record<PasswordField, string>> | null {
    if (!(error instanceof HttpErrorResponse) || error.status !== 400) return null;
    const result: Partial<Record<PasswordField, string>> = {};
    for (const [key, messages] of Object.entries<string[]>(error.error?.errors ?? {})) {
      const field = (['currentPassword', 'newPassword', 'confirmPassword'] as const).find(
        (name) => name.toLowerCase() === key.toLowerCase(),
      );
      if (field && messages.length) result[field] = messages.join('\n');
    }
    return Object.keys(result).length ? result : null;
  }
}
