import { Component, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { TagModule } from 'primeng/tag';

import { AuthService } from '../../core/services/auth.service';
import { apiErrorMessage } from '../../core/utils/api-error.util';

const NOT_BLANK = /\S/;

/** 我的資料: the signed-in user may change only their own name. UserId and roles are shown, not edited. */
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
}
