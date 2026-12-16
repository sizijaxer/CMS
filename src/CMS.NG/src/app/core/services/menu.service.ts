import { HttpClient } from '@angular/common/http';
import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { environment } from '@env/environment';
import { Subscription } from 'rxjs';

import { Menu } from '../models/menu';
import { apiErrorMessage } from '../utils/api-error.util';
import { AuthService } from './auth.service';

export const MENU_URL = `${environment.apiUrl}/menu`;

/**
 * The signed-in user's menu. Loads at sign-in and when the app starts (a refresh), and is forgotten on logout.
 * The API decides what is in it; it hides pages, it does not protect their data.
 */
@Injectable({ providedIn: 'root' })
export class MenuService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);

  private readonly menuState = signal<Menu | null>(null);
  private readonly errorState = signal<string | null>(null);
  private request?: Subscription;

  /** Null until it has loaded. */
  readonly menu = this.menuState.asReadonly();
  /** Why the last load failed; null while loading and after a success. */
  readonly error = this.errorState.asReadonly();

  /** Changes at sign-in and logout, but not when the user edits their name. */
  private readonly accessToken = computed(() => this.auth.profile()?.accessToken);

  constructor() {
    effect(() => {
      this.accessToken();
      untracked(() => {
        this.request?.unsubscribe();
        this.menuState.set(null);
        this.errorState.set(null);
        // token() is null for an expired one: the route guard then goes to the login page.
        if (this.auth.token()) this.load();
      });
    });
  }

  /** Loads the menu (again). The current one stays until the answer arrives. */
  load(): void {
    this.request?.unsubscribe();
    this.errorState.set(null);
    this.request = this.http.get<Menu>(MENU_URL).subscribe({
      next: (menu) => this.menuState.set(menu),
      error: (error: unknown) => this.errorState.set(apiErrorMessage(error)),
    });
  }
}
