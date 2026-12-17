import { Component, inject, input } from '@angular/core';
import { Router } from '@angular/router';
import { ButtonModule } from 'primeng/button';

import { PasswordForm } from '../../core/components/password-form/password-form';
import { AuthService } from '../../core/services/auth.service';
import { safeReturnUrl } from '../../core/utils/return-url.util';

/** The only page for a user who still has the system default password. No sidebar; see `changePasswordGuard`. */
@Component({
  selector: 'app-change-password',
  imports: [ButtonModule, PasswordForm],
  templateUrl: './change-password.html',
  styleUrl: './change-password.scss',
})
export class ChangePassword {
  private readonly router = inject(Router);
  protected readonly auth = inject(AuthService);

  /** Query parameter: the page to open after the change. */
  readonly returnUrl = input<string>();

  protected open(): void {
    void this.router.navigateByUrl(safeReturnUrl(this.returnUrl()));
  }
}
