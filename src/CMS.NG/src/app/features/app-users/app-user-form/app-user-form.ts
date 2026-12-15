import { Component, OnInit, inject, input, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { CheckboxModule } from 'primeng/checkbox';
import { InputTextModule } from 'primeng/inputtext';
import { MultiSelectModule } from 'primeng/multiselect';
import { Observable, forkJoin, of } from 'rxjs';

import { AppRoleLookup, AppUser, AppUserRequest } from '../../../core/models/app-user';
import { AppUserService } from '../../../core/services/app-user.service';
import { LookupService } from '../../../core/services/lookup.service';
import { apiErrorMessage } from '../../../core/utils/api-error.util';

const NOT_BLANK = /\S/;
/** '/', "." and ".." do not survive as a URL path segment; the API rejects them too. */
const USER_ID = /^(?!\s*\.{1,2}\s*$)[^/]+$/;

@Component({
  selector: 'app-app-user-form',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    ButtonModule,
    CheckboxModule,
    InputTextModule,
    MultiSelectModule,
  ],
  templateUrl: './app-user-form.html',
  styleUrl: './app-user-form.scss',
})
export class AppUserForm implements OnInit {
  private readonly userService = inject(AppUserService);
  private readonly lookupService = inject(LookupService);
  private readonly router = inject(Router);
  private readonly messages = inject(MessageService);

  /** Route parameter: the UserId when editing, absent when adding. */
  readonly id = input<string>();

  protected readonly roleOptions = signal<AppRoleLookup[]>([]);
  protected readonly ready = signal(false);
  protected readonly loadError = signal<string | null>(null);
  protected readonly saving = signal(false);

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
}
