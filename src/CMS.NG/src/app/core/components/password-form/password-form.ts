import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, output, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';

import { AuthService } from '../../services/auth.service';
import { showApiError } from '../../utils/api-error.util';
import {
  PASSWORD_POLICY_MESSAGE,
  passwordPolicyValidator,
  passwordsMatchValidator,
} from '../../utils/password.util';

type PasswordField = 'currentPassword' | 'newPassword' | 'confirmPassword';

/**
 * The signed-in user changes their password: on the profile page, and on the page for the default password. Put the
 * heading inside, with the id "password-heading". Shows its own toasts; `changed` fires after a success.
 */
@Component({
  selector: 'app-password-form',
  imports: [ReactiveFormsModule, ButtonModule, InputTextModule],
  templateUrl: './password-form.html',
  styleUrl: './password-form.scss',
})
export class PasswordForm {
  private readonly messages = inject(MessageService);
  private readonly auth = inject(AuthService);

  readonly changed = output<void>();

  protected readonly policyMessage = PASSWORD_POLICY_MESSAGE;
  protected readonly fields = [
    { name: 'currentPassword', label: '目前密碼', autocomplete: 'current-password' },
    { name: 'newPassword', label: '新密碼', autocomplete: 'new-password' },
    { name: 'confirmPassword', label: '確認新密碼', autocomplete: 'new-password' },
  ] as const;
  protected readonly submitting = signal(false);

  protected readonly form = new FormGroup(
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
  private readonly serverErrors = signal<Partial<Record<PasswordField, string>>>({});

  constructor() {
    for (const name of ['currentPassword', 'newPassword', 'confirmPassword'] as const) {
      this.form.controls[name].valueChanges.subscribe(() =>
        this.serverErrors.update(({ [name]: _, ...rest }) => rest),
      );
    }
  }

  protected fieldError(name: PasswordField): string | null {
    const control = this.form.controls[name];
    const server = this.serverErrors()[name];
    if (server) return server;
    if (!control.touched && !control.dirty) return null;
    if (control.hasError('required')) return '必填';
    if (control.hasError('passwordPolicy')) return PASSWORD_POLICY_MESSAGE;
    if (name === 'confirmPassword' && this.form.hasError('passwordMismatch')) {
      return '新密碼與確認新密碼不一致';
    }
    return null;
  }

  protected submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.submitting.set(true);
    this.auth.changePassword(this.form.getRawValue()).subscribe({
      next: () => {
        this.submitting.set(false);
        this.form.reset();
        this.messages.add({ severity: 'success', summary: '密碼已變更' });
        this.changed.emit();
      },
      error: (error: unknown) => {
        this.submitting.set(false);
        const fields = this.serverFieldErrors(error);
        if (fields) {
          this.serverErrors.set(fields);
        } else {
          showApiError(this.messages, '變更失敗', error);
        }
      },
    });
  }

  /** The 400's errors by form field (the API keys them by property name, e.g. CurrentPassword). */
  private serverFieldErrors(error: unknown): Partial<Record<PasswordField, string>> | null {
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
